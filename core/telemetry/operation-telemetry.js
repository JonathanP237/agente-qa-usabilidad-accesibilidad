// Fase 1 — Telemetría de operaciones (observabilidad básica, adelantada de Fase 2).
//
// Objetivo: registrar de forma estructurada los eventos de la frontera de
// herramientas MCP y del motor de ejecución (intentos, errores, recuperaciones,
// reincidencias), incluyendo errores que ocurren ANTES de persistir el resultado
// formal de un caso. Diagnóstico de Fase 0/1: la mayoría de los modos de error
// (validación Zod, demands de orquestación previos al claim, fallos entre el
// claim y persist) no quedan hoy en execution.json; solo llegan como isError al
// cliente o a stderr. Esta capa deja un rastro verificable y consultable.
//
// Diseño y restricciones (según instrucciones de Fase 1):
// - Registro append-only en NDJSON bajo <storageRoot>/telemetry/, SEPARADO de los
//   registros históricos sellados; NUNCA escribe dentro de executions/<id>/, por
//   lo que no puede alterar un manifiesto ni su hash.
// - No almacena credenciales, tokens, contraseñas ni datos sensibles: todo texto
//   libre se sanitiza (redacción de patrones sensibles y recorte de longitud).
// - Conserva el historial de intentos fallidos aunque una operación posterior
//   termine correctamente (append-only; no se sobrescribe).
// - Es best-effort: un fallo al registrar telemetría NO debe propagarse ni
//   cambiar el comportamiento del motor (se traga y se reporta por el callback
//   onError opcional). La telemetría nunca altera veredictos ni evidencias.
//
// Campos del evento (los solicitados en Fase 1), todos opcionales salvo eventId,
// category, layer, status y occurredAt, que el registrador completa:
//   eventId, executionId, testCaseId, correlationId, tool, layer, attempt,
//   invocationStatus, errorCode, errorCategory, message (sanitizado),
//   recoveryStrategy, recoveryResult, durationMs, occurredAt.

import { mkdir, appendFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

// Capas instrumentables reconocidas (para clasificar el origen del evento).
export const TELEMETRY_LAYERS = Object.freeze([
    'MCP_BOUNDARY',       // validación de argumentos / wrapper de herramienta
    'ORCHESTRATION',      // máquina de estados, locks, demands previos a persistir
    'EXECUTION_ENGINE',   // motor de ejecución de casos
    'BROWSER_RUNNER',     // runners Playwright (navegador)
    'PERSISTENCE',        // escritura/verificación de evidencia y resultado
    'ANALYSIS',           // consolidación / análisis de evidencias
    'UNKNOWN'
]);

// Categorías de error (clasificación tipada: técnico del agente, infraestructura,
// o defecto real del producto). Un defecto real del producto NO es un fallo
// operativo del agente y debe distinguirse en los indicadores.
export const ERROR_CATEGORIES = Object.freeze([
    'VALIDATION',          // argumento/esquema inválido (error del agente al invocar)
    'CONTRACT',            // violación de contrato/estado (orden, hash, aprobación)
    'INFRASTRUCTURE',      // navegador/red/FS/timeout: entorno, no producto
    'PERSISTENCE',         // fallo al escribir/verificar en disco
    'PRODUCT_DEFECT',      // incumplimiento real del SUT (NO es fallo del agente)
    'INTERNAL',            // error inesperado del propio agente
    'NONE'                 // evento informativo / éxito
]);

export const INVOCATION_STATUS = Object.freeze([
    'STARTED', 'SUCCEEDED', 'FAILED', 'RECOVERED', 'SKIPPED'
]);

// Patrones de datos potencialmente sensibles a redactar en los mensajes.
const SENSITIVE_PATTERNS = [
    /\b(password|passwd|pwd|secret|token|apikey|api[-_]?key|authorization|bearer|cookie|session[-_]?token)\b\s*[:=]\s*\S+/gi,
    /\b[A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g // correos: datos personales
];

// Sanitiza un mensaje técnico: redacta sensibles y recorta longitud.
export function sanitizeMessage(value, max = 1000) {
    if (value == null) return null;
    let text = typeof value === 'string' ? value : String(value?.message ?? value);
    for (const re of SENSITIVE_PATTERNS) text = text.replace(re, '[REDACTED]');
    if (text.length > max) text = text.slice(0, max) + '…';
    return text;
}

// Deriva una categoría de error a partir de un mensaje/código conocido. Heurística
// transparente y conservadora: ante la duda, INTERNAL (no asume PRODUCT_DEFECT).
export function classifyError(message, { fromProductVerdict = false } = {}) {
    if (fromProductVerdict) return 'PRODUCT_DEFECT';
    const t = (message ?? '').toString().toLowerCase();
    if (!t) return 'NONE';
    if (/invalid arguments|validation error|inválid|inválido|esquema|schema|strict|regex|uuid|formato/.test(t)) return 'VALIDATION';
    if (/aprobación|approval|hash|no está activa|ya fue procesado|no autorizad|contrato|oráculo|sin confirmar|ocupada|bloqueo|sellada|estado|finalizada|se requiere|corrida|fuera del plan|fuera de alcance|incompatible|inconsistente|ya revisad|ya sellad|pendient/.test(t)) return 'CONTRACT';
    if (/timeout|navigation|navegación|net::|econnrefused|chromium|browser|navegador|target closed|page\.|locator|disconnected/.test(t)) return 'INFRASTRUCTURE';
    if (/disk|espacio|write|escribir|persist|rename|eexist|enoent|evidence|evidencia|demasiado grande/.test(t)) return 'PERSISTENCE';
    return 'INTERNAL';
}

// Crea un registrador de telemetría. storageRoot por defecto es el mismo de las
// corridas, pero el subdirectorio 'telemetry' es independiente y nunca se sella.
export function createTelemetry({ storageRoot, clock = () => new Date().toISOString(), sink = null, onError = null } = {}) {
    const root = storageRoot ? join(resolve(storageRoot), 'telemetry') : null;
    const file = root ? join(root, 'operations.ndjson') : null;
    let ready = false;

    async function ensure() {
        if (!root || ready) return;
        await mkdir(root, { recursive: true });
        ready = true;
    }

    // Registra un evento. Best-effort: nunca lanza hacia el llamador.
    async function record(event = {}) {
        const normalized = {
            eventId: event.eventId ?? randomUUID(),
            occurredAt: event.occurredAt ?? clock(),
            correlationId: event.correlationId ?? null,
            executionId: event.executionId ?? null,
            testCaseId: event.testCaseId ?? null,
            tool: event.tool ?? null,
            layer: TELEMETRY_LAYERS.includes(event.layer) ? event.layer : 'UNKNOWN',
            attempt: Number.isInteger(event.attempt) ? event.attempt : null,
            invocationStatus: INVOCATION_STATUS.includes(event.invocationStatus) ? event.invocationStatus : null,
            errorCode: event.errorCode ?? null,
            errorCategory: ERROR_CATEGORIES.includes(event.errorCategory) ? event.errorCategory : (event.message != null || event.error != null ? classifyError(event.message ?? event.error, { fromProductVerdict: event.fromProductVerdict }) : 'NONE'),
            message: sanitizeMessage(event.message ?? event.error ?? null),
            recoveryStrategy: event.recoveryStrategy ?? null,
            recoveryResult: event.recoveryResult ?? null,
            durationMs: Number.isFinite(event.durationMs) ? event.durationMs : null
        };
        try {
            if (typeof sink === 'function') { await sink(normalized); return normalized; }
            if (file) { await ensure(); await appendFile(file, JSON.stringify(normalized) + '\n', 'utf8'); }
            return normalized;
        } catch (e) {
            if (typeof onError === 'function') { try { onError(e, normalized); } catch { /* best-effort */ } }
            return normalized;
        }
    }

    return { record, filePath: file };
}
