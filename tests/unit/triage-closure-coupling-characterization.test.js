// Fase 0 — Pruebas de CARACTERIZACIÓN del ACOPLAMIENTO triage -> cierre (estado ACTUAL).
// Documentan el comportamiento vigente de core/closure/exit-evaluation.js que la
// Fase 4 deberá cambiar: hoy la revisión del triage (estado REVIEWED_PARTIAL con
// casos pendientes) BLOQUEA el cierre documental mediante el blocker
// TRIAGE_NOT_FULLY_REVIEWED, incluso cuando la corrida está COMPLETED.
// Aísla el eje del problema 3 (el test existente en closure.test.js lo mezcla con
// una corrida INTERRUPTED). NO corrige nada; fija la línea base.
// En la Fase 4, al desacoplar el cierre del triage, estas aserciones cambiarán:
// será el efecto ESPERADO de la refactorización, no una regresión.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { hashObject } from '../../core/utils/hash.js';
import { evaluateExit } from '../../core/closure/exit-evaluation.js';

// Mismo patrón que tests/unit/closure.test.js: 5 casos, 2 FAILED, 3 PASSED, COMPLETED.
function data() {
    const id = randomUUID();
    const cases = Array.from({ length: 5 }, (_, i) => ({ id: `ACC-00${i + 1}`, mandatory: true, priority: 'HIGH', executionMode: 'AUTOMATED' }));
    const plan = { id: 'PLAN-123', testCases: cases, exitCriteria: { minimumExecutionRate: 100, minimumPassRate: 100, mandatoryHighPriorityMustPass: true, noOpenCriticalDefects: true, requireEvidence: true } };
    const evidences = cases.map(c => { const ev = randomUUID(); return { id: ev, testCaseId: c.id, executionId: id, artifactPath: `evidences/${ev}.json` }; });
    const execution = { id, planId: plan.id, planHash: hashObject(plan), productVersion: '1.0.1', status: 'COMPLETED', startedAt: '2026-11-25T01:00:00Z', results: cases.map((c, i) => ({ testCaseId: c.id, executionMode: c.executionMode, status: i < 2 ? 'FAILED' : 'PASSED', attempted: true, evidenceIds: [evidences[i].id] })), evidences };
    const approval = { planId: plan.id, planHash: execution.planHash, decision: 'APPROVED', approvedAt: '2026-11-25T00:00:00Z' };
    const triage = { executionId: id, status: 'REVIEWED', packetHash: 'a'.repeat(64), proposalHash: 'b'.repeat(64), review: { executionId: id, planHash: execution.planHash, packetHash: 'a'.repeat(64), proposalHash: 'b'.repeat(64), reviewHash: 'c'.repeat(64), status: 'REVIEWED', defects: [{ id: 'DEF-001', status: 'OPEN', severity: 'HIGH' }], pendingCaseIds: [], failedCasesWithoutConfirmedDefect: [] } };
    return { run: { execution, plan, approval }, triage, id };
}
const evalOf = d => evaluateExit(d.run, d.triage);

// ESTADO ACTUAL (a cambiar en Fase 4): un triage completamente revisado (REVIEWED,
// sin pendientes) permite el cierre, separado de que los criterios no se cumplan.
test('CARACTERIZACIÓN: triage REVIEWED completo habilita el cierre documental', () => {
    const r = evalOf(data());
    assert.equal(r.closureEligible, true);
    assert.ok(!r.closureBlockers.includes('TRIAGE_NOT_FULLY_REVIEWED'));
    assert.equal(r.criteriaStatus, 'NOT_MET'); // sigue habiendo casos FAILED
    assert.equal(r.releaseRecommendation, 'NOT_RECOMMENDED');
});

// ESTADO ACTUAL (a cambiar en Fase 4): el triage REVIEWED_PARTIAL con casos
// pendientes bloquea el cierre AUNQUE la corrida esté COMPLETED. Este es el eje
// exacto del problema 3 reportado: tras "aprobar" el triage, un caso FAILED sin
// defecto confirmado deja la corrida en estado parcial y el cierre bloqueado.
test('CARACTERIZACIÓN (deuda): triage REVIEWED_PARTIAL con pendientes bloquea el cierre de una corrida COMPLETED', () => {
    const d = data();
    d.triage.status = d.triage.review.status = 'REVIEWED_PARTIAL';
    d.triage.review.pendingCaseIds = ['ACC-001'];
    d.triage.review.failedCasesWithoutConfirmedDefect = ['ACC-001'];
    const r = evalOf(d);
    assert.equal(r.run?.execution?.status ?? d.run.execution.status, 'COMPLETED'); // la corrida NO está interrumpida
    assert.equal(r.closureEligible, false, 'ESTADO ACTUAL: el triage parcial bloquea el cierre');
    assert.ok(r.closureBlockers.includes('TRIAGE_NOT_FULLY_REVIEWED'), 'ESTADO ACTUAL: blocker de triage presente');
});

// ESTADO ACTUAL (a cambiar en Fase 4): sin revisión humana del triage
// (PENDING_HUMAN_REVIEW), el cierre también queda bloqueado.
test('CARACTERIZACIÓN (deuda): sin revisión humana del triage el cierre queda bloqueado', () => {
    const d = data();
    d.triage.status = 'PENDING_HUMAN_REVIEW';
    d.triage.review = null;
    const r = evalOf(d);
    assert.equal(r.closureEligible, false, 'ESTADO ACTUAL: la ausencia de revisión humana bloquea el cierre');
    assert.ok(r.closureBlockers.includes('TRIAGE_NOT_FULLY_REVIEWED'));
});
