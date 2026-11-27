// Bloque 2.2 — Runner de consolidación AUTOMÁTICA de defectos (sin triage manual).
//
// Reconstruye los hallazgos desde las evidencias verificadas de una corrida finalizada
// (reutiliza collectAccessibility + buildTriagePacket, ya existentes) y produce defectos
// lógicos únicos con consolidateDefects. Persiste el resultado en 'auto-defects.json',
// archivo ADITIVO independiente del triage v1 (defect-triage-*.json) y del registro
// histórico (defects.json): no mezcla ni altera ninguno.
//
// No solicita aprobación ni confirmación humana. Es determinista y re-ejecutable: el
// mismo estado produce el mismo resultado.

import { join } from 'node:path';
import { lstat } from 'node:fs/promises';
import { hashObject } from '../utils/hash.js';
import { writeJsonAtomic } from '../storage/json-storage.js';
import { buildTriagePacket } from './triage.js';
import { consolidateDefects } from './defect-consolidation.js';

const demand = (v, m) => { if (!v) throw new Error(m); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function exists(p) { try { await lstat(p); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; } }

export function createAutoConsolidationRunner({ collectAccessibility, write = writeJsonAtomic }) {
    // Reconstruye el paquete de hallazgos desde la evidencia verificada.
    async function build(executionId) {
        demand(typeof executionId === 'string' && UUID.test(executionId), 'Corrida inválida');
        const x = await collectAccessibility(executionId);
        const packet = buildTriagePacket(x);
        demand(packet.executionId === executionId, 'Corrida inconsistente');
        return { packet, plan: x.ctx.plan, dir: x.ctx.dir };
    }

    // Consolida y persiste los defectos lógicos. Idempotente (sobrescribe su propio archivo
    // de forma atómica); nunca toca defects.json ni defect-triage-*.json ni integrity.json.
    async function consolidate({ executionId }) {
        const { packet, plan, dir } = await build(executionId);
        const result = consolidateDefects(packet, { plan });
        const payload = { ...result, consolidationHash: hashObject(result.defects), generatedAt: new Date().toISOString() };
        // No escribe si la corrida está sellada (el sello es inmutable); sí permite consultar.
        if (!await exists(join(dir, 'integrity.json'))) {
            await write(join(dir, 'auto-defects.json'), payload);
        }
        return payload;
    }

    // Consulta pura (para cierre/reporte): reconstruye sin escribir.
    async function get({ executionId }) {
        const { packet, plan } = await build(executionId);
        const result = consolidateDefects(packet, { plan });
        return { ...result, consolidationHash: hashObject(result.defects) };
    }

    return { consolidate, get };
}
