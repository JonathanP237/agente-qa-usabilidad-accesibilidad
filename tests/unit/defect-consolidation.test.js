// Bloque 5 — Validación de la consolidación automática de defectos (identidad lógica).
// Verifica: un mismo problema detectado por varias herramientas y resoluciones produce
// UN defecto único con todas sus observaciones/casos; defectos realmente distintos NO se
// fusionan; la clasificación automática es determinista; y el conteo esperado de Portal
// Horizonte (2 defectos únicos a partir de 4 casos fallidos) se cumple.
import test from 'node:test';
import assert from 'node:assert/strict';
import { consolidateDefects } from '../../core/defects/defect-consolidation.js';

// Paquete sintético con la estructura de buildTriagePacket para Portal Horizonte:
// - image-alt (axe, WCAG-1.1.1, img) observado en ACC-001 (desktop) y ACC-002 (mobile)
// - WEB-CONTRACT-ACC-003 (contrato, WCAG-1.1.1, img, desktop)
// - WEB-CONTRACT-ACC-004 (contrato, WCAG-1.1.1, img, mobile)
// - color-contrast (axe, WCAG-1.4.3, .low-contrast) en ACC-001 y ACC-002
const url = 'http://127.0.0.1:8080/';
function packet() {
    const obs = (testCaseId, device, extra = {}) => ({ testCaseId, device, scenarioId: extra.scenarioId ?? 'INITIAL', evidenceId: `${testCaseId}-ev`, sha256: 'a'.repeat(64), sourceInvocationId: `${testCaseId}-inv`, impact: extra.impact ?? null, html: extra.html ?? null, failureSummary: extra.failureSummary ?? null, contractObservation: extra.contractObservation ?? null });
    return {
        type: 'DEFECT_TRIAGE_PACKET', executionId: '11111111-1111-4111-8111-111111111111', planId: 'PLAN-123', planHash: 'b'.repeat(64), productVersion: '2.0.0',
        failedCases: ['ACC-001', 'ACC-002', 'ACC-003', 'ACC-004'],
        groups: [
            { id: 'g-imagealt', ruleId: 'image-alt', engineVersion: '4.14.1', pageUrl: url, target: ['img'], criterionIds: ['WCAG-1.1.1'], plannedCriteria: [{ testCaseId: 'ACC-001', criterionIds: ['WCAG-4.1.2'] }, { testCaseId: 'ACC-002', criterionIds: ['WCAG-4.1.2'] }], observations: [obs('ACC-001', 'desktop', { impact: 'critical' }), obs('ACC-002', 'mobile', { impact: 'critical' })] },
            { id: 'g-web3', ruleId: 'WEB-CONTRACT-ACC-003', engineVersion: 'WEB_CONTRACT_V1', pageUrl: url, target: ['img'], criterionIds: ['WCAG-1.1.1'], plannedCriteria: [{ testCaseId: 'ACC-003', criterionIds: ['WCAG-1.1.1'] }], observations: [obs('ACC-003', 'desktop', { contractObservation: { imagesWithoutAlt: 1 } })] },
            { id: 'g-web4', ruleId: 'WEB-CONTRACT-ACC-004', engineVersion: 'WEB_CONTRACT_V1', pageUrl: url, target: ['img'], criterionIds: ['WCAG-1.1.1'], plannedCriteria: [{ testCaseId: 'ACC-004', criterionIds: ['WCAG-1.1.1'] }], observations: [obs('ACC-004', 'mobile', { contractObservation: { imagesWithoutAlt: 1 } })] },
            { id: 'g-contrast', ruleId: 'color-contrast', engineVersion: '4.14.1', pageUrl: url, target: ['.low-contrast'], criterionIds: ['WCAG-1.4.3'], plannedCriteria: [{ testCaseId: 'ACC-001', criterionIds: ['WCAG-4.1.2'] }, { testCaseId: 'ACC-002', criterionIds: ['WCAG-4.1.2'] }], observations: [obs('ACC-001', 'desktop', { impact: 'serious' }), obs('ACC-002', 'mobile', { impact: 'serious' })] }
        ]
    };
}
const plan = {
    requirements: [{ id: 'REQ-001', priority: 'HIGH', mandatory: true }, { id: 'REQ-002', priority: 'HIGH', mandatory: true }],
    testCases: [{ id: 'ACC-001', requirementIds: ['REQ-001'] }, { id: 'ACC-002', requirementIds: ['REQ-001'] }, { id: 'ACC-003', requirementIds: ['REQ-002'] }, { id: 'ACC-004', requirementIds: ['REQ-002'] }]
};

test('Portal Horizonte: 4 casos fallidos consolidan en 2 defectos lógicos únicos', () => {
    const r = consolidateDefects(packet(), { plan });
    assert.equal(r.uniqueDefectCount, 2, 'exactamente 2 defectos únicos');
    const titles = r.defects.map(d => d.title).sort();
    assert.ok(titles.some(t => /alternativa textual/i.test(t)), 'defecto de imagen sin alt');
    assert.ok(titles.some(t => /contraste/i.test(t)), 'defecto de contraste');
});

test('El defecto de imagen agrupa las observaciones de ACC-001..004, dos métodos y dos resoluciones', () => {
    const r = consolidateDefects(packet(), { plan });
    const img = r.defects.find(d => /alternativa textual/i.test(d.title));
    assert.deepEqual(img.testCaseIds, ['ACC-001', 'ACC-002', 'ACC-003', 'ACC-004'], 'los 4 casos asociados');
    assert.equal(img.occurrenceCount, 4, 'cuatro observaciones');
    assert.deepEqual(img.detectionMethods, ['AXE_SCAN', 'WEB_CONTRACT'], 'dos métodos de detección');
    assert.deepEqual(img.devices, ['desktop', 'mobile'], 'dos resoluciones');
    assert.deepEqual(img.requirementIds, ['REQ-001', 'REQ-002'], 'requisitos afectados derivados del plan');
});

test('No fusiona defectos de criterio o elemento distintos aunque ambos sean accesibilidad', () => {
    const r = consolidateDefects(packet(), { plan });
    const img = r.defects.find(d => /alternativa textual/i.test(d.title));
    const contrast = r.defects.find(d => /contraste/i.test(d.title));
    assert.notEqual(img.id, contrast.id);
    assert.deepEqual(contrast.testCaseIds, ['ACC-001', 'ACC-002']);
    assert.ok(contrast.criterionIds.includes('WCAG-1.4.3'));
    assert.ok(img.criterionIds.includes('WCAG-1.1.1'));
});

test('Clasificación automática determinista: severidad y prioridad propuestas, no confirmación humana', () => {
    const r = consolidateDefects(packet(), { plan });
    for (const d of r.defects) {
        assert.equal(d.classification, 'AUTOMATIC');
        assert.equal(d.status, 'AUTO_CLASSIFIED');
        assert.ok(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(d.severity));
        assert.ok(['HIGH', 'MEDIUM', 'LOW'].includes(d.priority));
        assert.ok(typeof d.recommendation === 'string' && d.recommendation.length > 0);
    }
    // Determinismo: dos ejecuciones producen el mismo resultado.
    assert.deepEqual(consolidateDefects(packet(), { plan }).defects, r.defects);
});

test('Elementos distintos con el mismo criterio NO se fusionan', () => {
    const p = packet();
    // Añade otro hallazgo WCAG-1.1.1 pero en un elemento distinto (otra imagen).
    p.groups.push({ id: 'g-other', ruleId: 'image-alt', engineVersion: '4.14.1', pageUrl: url, target: ['img.logo'], criterionIds: ['WCAG-1.1.1'], plannedCriteria: [{ testCaseId: 'ACC-001', criterionIds: ['WCAG-4.1.2'] }], observations: [{ testCaseId: 'ACC-001', device: 'desktop', scenarioId: 'INITIAL', evidenceId: 'x-ev', sha256: 'a'.repeat(64), sourceInvocationId: 'x', impact: 'critical' }] });
    const r = consolidateDefects(p, { plan });
    assert.equal(r.uniqueDefectCount, 3, 'mismo criterio pero distinto elemento => defecto adicional');
});
