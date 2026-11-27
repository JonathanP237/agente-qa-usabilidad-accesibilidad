// Fase 1 (ampliación) — Instrumentación TRANSVERSAL y reutilizable de herramientas MCP.
//
// Objetivo: registrar telemetría de TODAS las herramientas sin duplicar código en
// cada archivo de tools, preservando sus contratos y el formato de error propio de
// cada familia. Captura además los RECHAZOS DE ARGUMENTOS (Zod) que hoy ocurren
// antes del handler y se perdían: el wrapper valida el inputSchema con el MISMO
// esquema que usa el framework, ANTES de invocar el handler, y registra el rechazo
// como evento VALIDATION en la capa MCP_BOUNDARY.
//
// No modifica node_modules ni el SDK. Envuelve nuestras propias llamadas a
// server.registerTool. Si el esquema es válido, el handler recibe los MISMOS
// argumentos; la validación no se flexibiliza (si Zod rechaza, el wrapper también
// devuelve isError, igual que haría el framework). El framework puede volver a
// validar; la doble validación es idempotente y no cambia el resultado.
//
// Limitación documentada: si el framework MCP rechazara un argumento por una regla
// que nuestro esquema no reprodujera (no es el caso: usamos el MISMO objeto Zod),
// ese rechazo seguiría ocurriendo en el framework y no pasaría por aquí. Como
// pasamos el mismo inputSchema al framework y lo validamos nosotros primero, el
// punto de rechazo observable es el de este wrapper.

import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { classifyError } from '../core/telemetry/operation-telemetry.js';

// Extrae identificadores de correlación de los argumentos, de forma tolerante.
function ids(args) {
    return {
        executionId: typeof args?.executionId === 'string' ? args.executionId : null,
        testCaseId: typeof args?.testCaseId === 'string' ? args.testCaseId : null,
        planId: typeof args?.planId === 'string' ? args.planId : null
    };
}

// Crea un registrador de herramientas instrumentado sobre un McpServer dado.
// telemetry: instancia de createTelemetry(...). errorShape(name,message): produce
// el payload de error propio de la familia (para preservar los tipos existentes
// como PLAN_EXECUTION_ERROR, DEFECT_TRIAGE_ERROR, etc.).
export function createInstrumentedRegistrar(server, telemetry, {
    defaultErrorType = 'TOOL_ERROR',
    errorSlice = 1000,
    toStderr = true
} = {}) {
    return function registerInstrumented(name, meta, handler, options = {}) {
        const { inputSchema } = meta;
        const errorType = options.errorType ?? defaultErrorType;
        const slice = options.errorSlice ?? errorSlice;
        // errorPayload permite conservar el formato exacto de cada familia.
        const errorPayload = options.errorPayload ?? (message => ({ type: errorType, status: 'ERROR', error: String(message).slice(0, slice) }));

        server.registerTool(name, meta, async rawArgs => {
            const correlationId = randomUUID();
            const { executionId, testCaseId } = ids(rawArgs);
            const start = performance.now();
            void telemetry.record({ correlationId, executionId, testCaseId, tool: name, layer: 'MCP_BOUNDARY', attempt: 1, invocationStatus: 'STARTED' });

            // 1) Validación de argumentos ANTES del handler (captura el rechazo Zod).
            let args = rawArgs;
            if (inputSchema && typeof inputSchema.safeParse === 'function') {
                const parsed = inputSchema.safeParse(rawArgs);
                if (!parsed.success) {
                    const message = `Invalid arguments for tool ${name}: ${parsed.error?.issues?.map(i => `${i.path?.join('.') || '(root)'}: ${i.message}`).join('; ') ?? 'esquema inválido'}`;
                    if (toStderr) console.error(name, message);
                    void telemetry.record({ correlationId, executionId, testCaseId, tool: name, layer: 'MCP_BOUNDARY', attempt: 1, invocationStatus: 'FAILED', errorCategory: 'VALIDATION', message, durationMs: performance.now() - start });
                    return { isError: true, content: [{ type: 'text', text: JSON.stringify(errorPayload(message)) }] };
                }
                args = parsed.data;
            }

            // 2) Handler, con telemetría de resultado.
            try {
                const result = await handler(args);
                // Familias que no lanzan y devuelven {status:'ERROR'} en el cuerpo:
                // se registran como FAILED y se respeta su normalización isError propia.
                if (options.resultStatusError && result && result.status === 'ERROR') {
                    void telemetry.record({ correlationId, executionId, testCaseId, tool: name, layer: options.layer ?? 'MCP_BOUNDARY', attempt: 1, invocationStatus: 'FAILED', message: result.error ?? 'ERROR', durationMs: performance.now() - start });
                    return { isError: true, content: [{ type: 'text', text: JSON.stringify(result) }] };
                }
                void telemetry.record({ correlationId, executionId, testCaseId, tool: name, layer: options.layer ?? 'MCP_BOUNDARY', attempt: 1, invocationStatus: 'SUCCEEDED', durationMs: performance.now() - start });
                return { content: [{ type: 'text', text: JSON.stringify(result) }] };
            } catch (e) {
                const message = String(e?.message ?? e);
                if (toStderr) console.error(name, message);
                void telemetry.record({ correlationId, executionId, testCaseId, tool: name, layer: 'MCP_BOUNDARY', attempt: 1, invocationStatus: 'FAILED', errorCategory: classifyError(message), message, durationMs: performance.now() - start });
                return { isError: true, content: [{ type: 'text', text: JSON.stringify(errorPayload(message)) }] };
            }
        });
    };
}
