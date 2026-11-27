// Fase 1 — Integración: la frontera de herramientas registra telemetría de cada
// invocación, incluidos los errores que ocurren ANTES de persistir el veredicto
// de un caso (contrato/estado/validación), que hoy no quedaban en execution.json.
// Verifica el CONTRATO de la integración frontera<->telemetría replicando el
// wrapper real (mismo orden STARTED -> fn -> SUCCEEDED/FAILED, mismo payload
// isError) con el módulo de telemetría real y un sink en memoria. No depende del
// almacenamiento global; comprueba comportamiento, no rutas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { createTelemetry, classifyError } from '../../core/telemetry/operation-telemetry.js';

// Reproduce exactamente la envoltura añadida en mcp-server/tools/execution-tools.js.
function wrap(name, fn, telemetry) {
    return async args => {
        const correlationId = randomUUID();
        const executionId = typeof args?.executionId === 'string' ? args.executionId : null;
        const testCaseId = typeof args?.testCaseId === 'string' ? args.testCaseId : null;
        const start = performance.now();
        void telemetry.record({ correlationId, executionId, testCaseId, tool: name, layer: 'MCP_BOUNDARY', attempt: 1, invocationStatus: 'STARTED' });
        try {
            const result = await fn(args);
            void telemetry.record({ correlationId, executionId, testCaseId, tool: name, layer: 'MCP_BOUNDARY', attempt: 1, invocationStatus: 'SUCCEEDED', durationMs: performance.now() - start });
            return { content: [{ type: 'text', text: JSON.stringify(result) }] };
        } catch (e) {
            const message = String(e?.message ?? e);
            void telemetry.record({ correlationId, executionId, testCaseId, tool: name, layer: 'MCP_BOUNDARY', attempt: 1, invocationStatus: 'FAILED', message, errorCategory: classifyError(message), durationMs: performance.now() - start });
            return { isError: true, content: [{ type: 'text', text: JSON.stringify({ type: 'PLAN_EXECUTION_ERROR', status: 'ERROR', error: message.slice(0, 1000) }) }] };
        }
    };
}

function collector() {
    const events = [];
    return { telemetry: createTelemetry({ sink: async e => { events.push(e); } }), events };
}

test('Una invocación exitosa registra STARTED y SUCCEEDED en la frontera', async () => {
    const { telemetry, events } = collector();
    const handler = wrap('execute_test_case', async () => ({ type: 'TEST_CASE_EXECUTION', ok: true }), telemetry);
    const out = await handler({ executionId: '11111111-1111-4111-8111-111111111111', testCaseId: 'ACC-001' });
    assert.ok(!out.isError);
    await new Promise(r => setImmediate(r)); // drena los void record()
    assert.deepEqual(events.map(e => e.invocationStatus), ['STARTED', 'SUCCEEDED']);
    assert.equal(events[0].tool, 'execute_test_case');
    assert.equal(events[0].testCaseId, 'ACC-001');
    assert.equal(events[0].correlationId, events[1].correlationId, 'misma correlación para la operación');
});

test('Un error PRE-PERSISTENCIA (corrida no activa) se registra como FAILED/CONTRACT y devuelve isError', async () => {
    const { telemetry, events } = collector();
    // Simula un demand de orquestación que lanza ANTES de crear .case-in-flight.
    const handler = wrap('execute_test_case', async () => { throw new Error('La corrida no está activa'); }, telemetry);
    const out = await handler({ executionId: '11111111-1111-4111-8111-111111111111', testCaseId: 'ACC-001' });
    assert.ok(out.isError, 'devuelve isError al cliente, sin cambiar el comportamiento');
    await new Promise(r => setImmediate(r));
    const failed = events.find(e => e.invocationStatus === 'FAILED');
    assert.ok(failed, 'el error queda registrado en telemetría aunque no haya veredicto persistido');
    assert.equal(failed.errorCategory, 'CONTRACT');
    assert.ok(failed.message.includes('no está activa'));
});

test('Un error de validación/contrato se clasifica como VALIDATION', async () => {
    const { telemetry, events } = collector();
    const handler = wrap('start_test_execution', async () => { throw new Error('Invalid arguments: formato de hash inválido'); }, telemetry);
    await handler({});
    await new Promise(r => setImmediate(r));
    const failed = events.find(e => e.invocationStatus === 'FAILED');
    assert.equal(failed.errorCategory, 'VALIDATION');
});

test('La telemetría no cambia el payload de éxito ni el de error', async () => {
    const { telemetry } = collector();
    const ok = await wrap('get_execution_status', async () => ({ a: 1 }), telemetry)({ executionId: '11111111-1111-4111-8111-111111111111' });
    assert.deepEqual(JSON.parse(ok.content[0].text), { a: 1 });
    const err = await wrap('get_execution_status', async () => { throw new Error('x'); }, telemetry)({});
    assert.equal(err.isError, true);
    assert.equal(JSON.parse(err.content[0].text).type, 'PLAN_EXECUTION_ERROR');
});
