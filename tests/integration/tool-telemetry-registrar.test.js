// Fase 1 (ampliación) — El registrador transversal instrumenta las herramientas,
// captura el RECHAZO DE ARGUMENTOS (Zod) antes del handler, y preserva el tipo de
// error propio de cada familia. Usa un McpServer simulado que replica el contrato
// usado por el repo (registerTool(name, meta, handler)) y ejecuta el handler con
// los mismos argumentos.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as z from 'zod/v4';
import { createTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { createInstrumentedRegistrar } from '../../mcp-server/tool-telemetry.js';

// McpServer de prueba: guarda los handlers registrados para invocarlos.
function fakeServer() {
    const handlers = new Map();
    return { registerTool: (name, _meta, handler) => handlers.set(name, handler), call: (name, args) => handlers.get(name)(args) };
}
function collector() {
    const events = [];
    return { telemetry: createTelemetry({ sink: async e => { events.push(e); } }), events };
}
const drain = () => new Promise(r => setImmediate(r));

test('Invocación válida: registra STARTED y SUCCEEDED y pasa los datos parseados al handler', async () => {
    const { telemetry, events } = collector();
    const server = fakeServer();
    const instrument = createInstrumentedRegistrar(server, telemetry, { defaultErrorType: 'DEFECT_TRIAGE_ERROR', toStderr: false });
    const schema = z.object({ executionId: z.uuid() }).strict();
    instrument('get_defect_triage', { title: 't', description: 'd', inputSchema: schema }, async a => ({ ok: true, got: a.executionId }));
    const out = await server.call('get_defect_triage', { executionId: '11111111-1111-4111-8111-111111111111' });
    assert.deepEqual(JSON.parse(out.content[0].text), { ok: true, got: '11111111-1111-4111-8111-111111111111' });
    await drain();
    assert.deepEqual(events.map(e => e.invocationStatus), ['STARTED', 'SUCCEEDED']);
});

test('Rechazo de argumentos (Zod) ANTES del handler: registra FAILED/VALIDATION y no invoca el handler', async () => {
    const { telemetry, events } = collector();
    const server = fakeServer();
    const instrument = createInstrumentedRegistrar(server, telemetry, { defaultErrorType: 'DEFECT_TRIAGE_ERROR', toStderr: false });
    const schema = z.object({ executionId: z.uuid() }).strict();
    let handlerCalled = false;
    instrument('get_defect_triage', { title: 't', description: 'd', inputSchema: schema }, async () => { handlerCalled = true; return { ok: true }; });
    const out = await server.call('get_defect_triage', { executionId: 'no-es-uuid' });
    assert.ok(out.isError, 'devuelve isError');
    assert.equal(JSON.parse(out.content[0].text).type, 'DEFECT_TRIAGE_ERROR', 'preserva el tipo de error de la familia');
    assert.equal(handlerCalled, false, 'el handler NO se invoca con argumentos inválidos');
    await drain();
    const failed = events.find(e => e.invocationStatus === 'FAILED');
    assert.ok(failed, 'el rechazo pre-handler queda registrado');
    assert.equal(failed.errorCategory, 'VALIDATION');
    assert.ok(failed.message.includes('Invalid arguments for tool get_defect_triage'));
});

test('Campo extra con .strict(): se rechaza como VALIDATION antes del handler', async () => {
    const { telemetry, events } = collector();
    const server = fakeServer();
    const instrument = createInstrumentedRegistrar(server, telemetry, { toStderr: false });
    const schema = z.object({ executionId: z.uuid() }).strict();
    instrument('x', { title: 't', description: 'd', inputSchema: schema }, async () => ({ ok: true }));
    const out = await server.call('x', { executionId: '11111111-1111-4111-8111-111111111111', extra: 1 });
    assert.ok(out.isError);
    await drain();
    assert.equal(events.find(e => e.invocationStatus === 'FAILED').errorCategory, 'VALIDATION');
});

test('Error dentro del handler: se clasifica según el mensaje y preserva el tipo de familia', async () => {
    const { telemetry, events } = collector();
    const server = fakeServer();
    const instrument = createInstrumentedRegistrar(server, telemetry, { defaultErrorType: 'EXECUTION_CLOSURE_ERROR', toStderr: false });
    const schema = z.object({ executionId: z.uuid() }).strict();
    instrument('evaluate_execution_exit', { title: 't', description: 'd', inputSchema: schema }, async () => { throw new Error('Se requiere una corrida finalizada'); });
    const out = await server.call('evaluate_execution_exit', { executionId: '11111111-1111-4111-8111-111111111111' });
    assert.equal(JSON.parse(out.content[0].text).type, 'EXECUTION_CLOSURE_ERROR');
    await drain();
    const failed = events.find(e => e.invocationStatus === 'FAILED');
    assert.equal(failed.errorCategory, 'CONTRACT');
});

// Bloque 5 (ampliación): verificación en archivo NDJSON real y sin duplicados.
import { createTelemetry as realTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Captura en NDJSON real: rechazo pre-handler, error de ejecución, operación válida; sin duplicados por invocación', async t => {
    const root = await mkdtemp(join(tmpdir(), 'uxa-tele-ndjson-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const telemetry = realTelemetry({ storageRoot: root });
    const server = fakeServer();
    const instrument = createInstrumentedRegistrar(server, telemetry, { defaultErrorType: 'PLAN_EXECUTION_ERROR', toStderr: false });
    const schema = z.object({ executionId: z.uuid(), testCaseId: z.string().regex(/^(ACC|USA)-\d{3,}$/) }).strict();
    let handlerCalls = 0;
    instrument('execute_test_case', { title: 't', description: 'd', inputSchema: schema }, async a => {
        handlerCalls++;
        if (a.testCaseId === 'ACC-002') throw new Error('La corrida no está activa');
        return { ok: true };
    });

    // 1) Rechazo pre-handler (testCaseId inválido).
    const bad = await server.call('execute_test_case', { executionId: '11111111-1111-4111-8111-111111111111', testCaseId: 'MAL' });
    assert.ok(bad.isError);
    // 2) Error dentro del handler.
    const err = await server.call('execute_test_case', { executionId: '11111111-1111-4111-8111-111111111111', testCaseId: 'ACC-002' });
    assert.ok(err.isError);
    // 3) Operación válida POSTERIOR al rechazo (los fallos previos no la impiden).
    const ok = await server.call('execute_test_case', { executionId: '11111111-1111-4111-8111-111111111111', testCaseId: 'ACC-001' });
    assert.ok(!ok.isError);
    assert.equal(handlerCalls, 2, 'el handler no se invocó para el argumento inválido (solo ACC-002 y ACC-001)');

    // Espera a que el appendFile best-effort drene.
    await new Promise(r => setTimeout(r, 100));
    const lines = (await readFile(join(root, 'telemetry', 'operations.ndjson'), 'utf8')).trim().split('\n').map(l => JSON.parse(l));
    const byCorr = new Map();
    for (const e of lines) { if (!byCorr.has(e.correlationId)) byCorr.set(e.correlationId, []); byCorr.get(e.correlationId).push(e); }
    // Tres invocaciones => tres correlationId distintos.
    assert.equal(byCorr.size, 3, 'una correlación por invocación, sin duplicados');
    // Cada invocación tiene exactamente un terminal (SUCCEEDED o FAILED), nunca ambos.
    for (const [, evs] of byCorr) {
        const terminals = evs.filter(e => ['SUCCEEDED', 'FAILED'].includes(e.invocationStatus));
        assert.equal(terminals.length, 1, 'un único evento terminal por invocación (no duplicado)');
    }
    const validation = lines.find(e => e.invocationStatus === 'FAILED' && e.errorCategory === 'VALIDATION');
    assert.ok(validation, 'el rechazo pre-handler quedó como FAILED/VALIDATION en el NDJSON');
    const contract = lines.find(e => e.invocationStatus === 'FAILED' && e.errorCategory === 'CONTRACT');
    assert.ok(contract, 'el error de ejecución quedó como FAILED/CONTRACT');
    assert.ok(lines.some(e => e.invocationStatus === 'SUCCEEDED'), 'la operación válida posterior quedó como SUCCEEDED');
    // Preservación: los fallos siguen presentes junto al éxito.
    assert.equal(lines.filter(e => e.invocationStatus === 'FAILED').length, 2);
});
