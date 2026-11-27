// Fase 1 (ampliación) — Pruebas de RECUPERACIÓN SEGURA e inyección de fallos sobre
// el motor de ejecución real (createPlanExecution), complementando las ya
// existentes en plan-execution.test.js. Verifican las garantías del bloque 4:
//  - identificar inequívocamente una operación interrumpida (claim .case-in-flight);
//  - no duplicar ejecuciones ni resultados;
//  - no eliminar claims de operaciones activas;
//  - no sobrescribir resultados ya confirmados;
//  - conservar la evidencia/estado de un intento fallido;
//  - permitir reinicio tras interrupción (INTERRUPTED) sin reabrir la corrida.
//
// Los fallos aquí son SIMULADOS por inyección (runner que lanza, escritura que
// falla), claramente distintos de los errores observados en uso real. No se
// altera ningún veredicto; se comprueba el comportamiento del motor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, rm, lstat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { createPlanExecution } from '../../core/execution/plan-execution.js';
import { keyboardReport, fakeKeyboard } from '../fixtures/phase12-keyboard.js';

const fixture = JSON.parse(await readFile(new URL('../fixtures/phase12-plan.json', import.meta.url), 'utf8'));

// Reusa el mismo arnés de dependencias simuladas que tests/unit/plan-execution.test.js.
async function setup(t) {
    const root = await mkdtemp(join(tmpdir(), 'uxa-recovery-')); t.after(() => rm(root, { recursive: true, force: true }));
    const plan = structuredClone(fixture), id = randomUUID(), dir = join(root, 'executions', id), hash = 'a'.repeat(64); await mkdir(dir, { recursive: true });
    let execution = { id, planId: plan.id, planHash: hash, productVersion: plan.productVersion, status: 'RUNNING', results: plan.testCases.map(c => ({ testCaseId: c.id, executionMode: c.executionMode, status: 'DESIGNED', attempted: false, evidenceIds: [] })), evidences: [] };
    let approved = true, calls = 0, failWrite = false, runnerOpts, runOverride, activeHash = hash;
    const deps = { storageRoot: root, loadPlan: async () => ({ plan, planHash: activeHash }), loadApproval: async () => { if (!approved) throw Object.assign(new Error('missing'), { code: 'ENOENT' }); return { planHash: hash }; }, verifyApproval: async () => { if (!approved) throw new Error('sin aprobación'); return { plan, planHash: activeHash }; }, startExecution: async () => execution, loadExecution: async () => ({ execution: structuredClone(execution), plan }), finishExecution: async (_, results, __, status) => execution = { ...execution, results, status }, saveEvidence: async input => ({ id: randomUUID(), testCaseId: input.testCaseId, source: input.source }), verifyEvidence: async () => {}, validateExecution: e => e, validateResultsAgainstPlan: () => {}, writeJsonAtomic: async (_, v) => { if (failWrite) throw new Error('disk failure'); execution = v; }, hashObject: o => JSON.stringify(o), requireExecutionDirectory: async () => dir, requireDirectory: async p => assert.ok((await lstat(p)).isDirectory()), requireRegularFile: async p => assert.ok((await lstat(p)).isFile()), assertExecutionUnsealed: async () => {}, runKeyboard: async a => { calls++; return runOverride ? runOverride(a) : fakeKeyboard(root, a, runnerOpts); } };
    const run = createPlanExecution(deps);
    return { run, plan, id, dir, hash, calls: () => calls, failWrite: v => failWrite = v, override: v => runOverride = v, execution: () => execution, invoke: (tc = 'ACC-001') => run.execute({ executionId: id, testCaseId: tc }) };
}

async function claimExists(dir) { try { await lstat(join(dir, '.case-in-flight')); return true; } catch { return false; } }

test('IDENTIFICACIÓN: un fallo de persistencia deja un claim identificable con el caso y el estado reporta inFlight', async t => {
    const s = await setup(t);
    s.failWrite(true);
    await assert.rejects(s.invoke('ACC-001'), /disk failure/);
    assert.ok(await claimExists(s.dir), 'el claim queda para identificar la operación interrumpida');
    const claim = JSON.parse(await readFile(join(s.dir, '.case-in-flight'), 'utf8'));
    assert.equal(claim.testCaseId, 'ACC-001', 'el claim identifica inequívocamente el caso');
    assert.equal(claim.planHash, s.hash, 'el claim ata la operación al hash del plan');
    assert.equal((await s.run.status({ executionId: s.id })).inFlight, true);
});

test('NO ELIMINA claim activo ni permite repetir: el siguiente intento se rechaza sin tocar el claim', async t => {
    const s = await setup(t);
    s.failWrite(true);
    await assert.rejects(s.invoke('ACC-001'), /disk failure/);
    const before = await readFile(join(s.dir, '.case-in-flight'), 'utf8');
    await assert.rejects(s.invoke('ACC-001'), /sin confirmar/, 'no permite repetir el caso con claim activo');
    await assert.rejects(s.invoke('ACC-002'), /sin confirmar/, 'tampoco permite avanzar a otro caso');
    assert.equal(await readFile(join(s.dir, '.case-in-flight'), 'utf8'), before, 'el claim de la operación activa no se elimina ni se altera');
    assert.equal(s.calls(), 1, 'el runner no se vuelve a invocar (no duplica ejecución)');
});

test('NO SOBRESCRIBE un resultado confirmado: tras un caso PASSED, no se puede repetir', async t => {
    const s = await setup(t);
    const r = await s.invoke('ACC-001');
    assert.equal(r.result.status, 'PASSED');
    assert.equal(await claimExists(s.dir), false, 'el claim se libera tras confirmar el resultado');
    await assert.rejects(s.invoke('ACC-001'), /procesado/, 'un resultado confirmado no se sobrescribe');
    assert.equal(s.calls(), 1);
});

test('REINICIO tras INTERRUPCIÓN: finish con pendientes marca BLOCKED e impide reabrir la corrida', async t => {
    const s = await setup(t);
    await s.invoke('ACC-001'); // un caso procesado
    const fin = await s.run.finish({ executionId: s.id });
    assert.equal(fin.status, 'INTERRUPTED');
    assert.ok(fin.counts.BLOCKED >= 1, 'los casos no ejecutados quedan BLOCKED, identificables');
    assert.equal(fin.sealed, false);
    await assert.rejects(s.invoke('ACC-002'), /no está activa/, 'no se reabre una corrida ya finalizada');
});

test('CONSERVA el error del runner como veredicto ERROR sin inventar evidencia (fallo transitorio simulado)', async t => {
    const s = await setup(t);
    s.override(() => { throw new Error('net::ERR_CONNECTION_REFUSED'); }); // infraestructura transitoria simulada
    const r = await s.invoke('ACC-001');
    assert.equal(r.result.status, 'ERROR');
    assert.equal(r.result.evidenceIds.length, 0, 'no se inventa evidencia para un error');
    assert.equal(await claimExists(s.dir), false, 'un ERROR con veredicto persistido libera el claim (operación completada con veredicto)');
    // No hay reintento automático del mismo caso: queda procesado como ERROR.
    await assert.rejects(s.invoke('ACC-001'), /procesado/);
    assert.equal(s.calls(), 1, 'no se reintenta automáticamente un error (no se oculta con un reintento)');
});
