// Fase 1 — Pruebas de la telemetría de operaciones (core/telemetry/operation-telemetry.js).
// Verifican: sanitización de datos sensibles, clasificación tipada de errores,
// registro append-only que conserva intentos fallidos, separación del registro
// sellado, y que un fallo al registrar no se propaga (best-effort).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTelemetry, sanitizeMessage, classifyError, ERROR_CATEGORIES, TELEMETRY_LAYERS } from '../../core/telemetry/operation-telemetry.js';

test('Sanitiza credenciales y correos, y recorta la longitud', () => {
    assert.ok(sanitizeMessage('password=secreta123').includes('[REDACTED]'));
    assert.ok(!sanitizeMessage('token: abc.def.ghi').includes('abc.def.ghi'));
    assert.ok(sanitizeMessage('contacto ana.prueba@example.com falló').includes('[REDACTED]'));
    const long = 'x'.repeat(5000);
    assert.ok(sanitizeMessage(long, 1000).length <= 1001);
    assert.equal(sanitizeMessage(null), null);
});

test('Clasifica errores por categoría tipada sin asumir defecto de producto', () => {
    assert.equal(classifyError('Invalid arguments for tool execute_test_case'), 'VALIDATION');
    assert.equal(classifyError('El plan vigente cambió; revisar aprobación'), 'CONTRACT');
    assert.equal(classifyError('page.goto timeout 15000ms exceeded; net::ERR'), 'INFRASTRUCTURE');
    assert.equal(classifyError('disk failure al escribir evidencia'), 'PERSISTENCE');
    assert.equal(classifyError('algo totalmente inesperado'), 'INTERNAL');
    // Un veredicto de producto se marca explícitamente como defecto, nunca por heurística.
    assert.equal(classifyError('Se observaron reglas con infracciones', { fromProductVerdict: true }), 'PRODUCT_DEFECT');
    assert.ok(ERROR_CATEGORIES.includes('PRODUCT_DEFECT') && ERROR_CATEGORIES.includes('INFRASTRUCTURE'));
});

test('Registra en NDJSON append-only y conserva intentos fallidos aunque haya éxito posterior', async t => {
    const root = await mkdtemp(join(tmpdir(), 'uxa-telemetry-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const tele = createTelemetry({ storageRoot: root });
    const corr = 'corr-1';
    await tele.record({ correlationId: corr, tool: 'execute_test_case', layer: 'MCP_BOUNDARY', attempt: 1, invocationStatus: 'FAILED', message: 'Corrida ocupada o bloqueo residual' });
    await tele.record({ correlationId: corr, tool: 'execute_test_case', layer: 'MCP_BOUNDARY', attempt: 2, invocationStatus: 'SUCCEEDED' });
    const lines = (await readFile(tele.filePath, 'utf8')).trim().split('\n').map(l => JSON.parse(l));
    assert.equal(lines.length, 2, 'ambos intentos quedan registrados (append-only)');
    assert.equal(lines[0].invocationStatus, 'FAILED');
    assert.equal(lines[0].errorCategory, 'CONTRACT');
    assert.equal(lines[1].invocationStatus, 'SUCCEEDED');
    // El intento fallido no se borra por el éxito posterior.
    assert.ok(lines.some(l => l.invocationStatus === 'FAILED'));
});

test('La telemetría es independiente del registro sellado (escribe solo en telemetry/)', async t => {
    const root = await mkdtemp(join(tmpdir(), 'uxa-telemetry-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const tele = createTelemetry({ storageRoot: root });
    await tele.record({ tool: 'x', layer: 'MCP_BOUNDARY', invocationStatus: 'STARTED' });
    const dir = (await lstat(join(root, 'telemetry'))).isDirectory();
    assert.ok(dir, 'escribe bajo telemetry/');
    await assert.rejects(lstat(join(root, 'executions')), e => e.code === 'ENOENT', 'no toca executions/');
});

test('Un fallo al escribir la telemetría no se propaga (best-effort)', async () => {
    let called = false;
    const tele = createTelemetry({ sink: async () => { called = true; throw new Error('sink roto'); }, onError: () => {} });
    const out = await tele.record({ tool: 'x', layer: 'MCP_BOUNDARY', invocationStatus: 'STARTED' });
    assert.ok(called, 'intentó registrar');
    assert.ok(out && out.eventId, 'devuelve el evento normalizado sin lanzar');
});

test('Normaliza capa desconocida a UNKNOWN y completa campos obligatorios', async () => {
    const tele = createTelemetry({ sink: async e => e });
    const e = await tele.record({ layer: 'INVENTADA', tool: null });
    assert.equal(e.layer, 'UNKNOWN');
    assert.ok(e.eventId && e.occurredAt);
    assert.ok(TELEMETRY_LAYERS.includes('EXECUTION_ENGINE'));
});
