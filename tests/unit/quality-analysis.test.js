// Bloque 3 (corrección) — Pruebas del análisis de calidad asistido por IA.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareQualityContext, validateQualityAnalysis } from '../../core/reporting/quality-analysis.js';
import { saveQualityAnalysis, loadQualityAnalysis } from '../../core/reporting/quality-store.js';
import { deriveCriterionAnalysis, extractDefectDetail } from '../../core/reporting/client-analysis.js';

function baseReport() {
    return {
        executionId: '11111111-1111-4111-8111-111111111111',
        productVersion: '2.0.0', objective: 'Objetivo', scope: { baseUrl: 'http://127.0.0.1:8080/' },
        evaluation: {
            executionHash: 'd'.repeat(64), criteriaStatus: 'NOT_MET', releaseRecommendation: 'NOT_RECOMMENDED',
            criteria: [{ id: 'PASS_RATE', required: 100, observed: 71.4, status: 'NOT_MET' }],
            metrics: { planned: 2, attempted: 2, passed: 1, counts: { PASSED: 1, FAILED: 1 }, executionRate: 100, passRate: 50, casesWithVerifiedEvidence: 2 }
        },
        cases: [
            { id: 'ACC-001', title: 'Escaneo', requirements: ['REQ-001'], plannedCriteria: ['WCAG-4.1.2'], device: 'desktop', status: 'FAILED', expected: 'Cero infracciones.', reason: 'Se observaron infracciones.', evidenceIds: ['e1'] },
            { id: 'USA-001', title: 'Búsqueda', requirements: ['REQ-003'], plannedCriteria: ['ISO9241-EFFECTIVENESS'], device: 'desktop', status: 'PASSED', expected: 'Filtra servicios.', reason: null, evidenceIds: ['e2'] }
        ],
        requirementAnalysis: [
            { requirementId: 'REQ-001', title: 'Sin infracciones', verdict: 'FAILED', devicesCovered: ['desktop'], expected: 'Cero infracciones.', observed: 'Imagen sin alt.', defectIds: ['DEF-001'], cases: [{ id: 'ACC-001', device: 'desktop', status: 'FAILED' }], evidenceIds: ['e1'] },
            { requirementId: 'REQ-003', title: 'Buscador', verdict: 'PASSED', devicesCovered: ['desktop'], expected: 'Filtra.', observed: 'Filtró.', defectIds: [], cases: [{ id: 'USA-001', device: 'desktop', status: 'PASSED' }], evidenceIds: ['e2'] }
        ],
        criterionAnalysis: [
            { criterionId: 'WCAG-1.1.1', outcome: 'VIOLATION_OBSERVED', provenance: 'DISCOVERED', defectIds: ['DEF-001'] },
            { criterionId: 'WCAG-4.1.2', outcome: 'INSUFFICIENT_EVIDENCE', provenance: 'PLANNED', defectIds: [] }
        ],
        accessibility: [{ caseId: 'ACC-001', rules: [{ ruleId: 'image-alt', impact: 'critical', nodes: 1, criteria: ['WCAG-1.1.1'] }], evidenceId: 'e1' }],
        defects: [{ id: 'DEF-001', title: 'Imagen sin alt', severity: 'HIGH', priority: 'HIGH', criterionIds: ['WCAG-1.1.1'], requirementIds: ['REQ-001'], testCaseIds: ['ACC-001'], occurrenceCount: 2, elementLabel: 'una imagen (img)', expectedResult: 'Debe tener alt.', actualResult: 'Sin alt.', measurement: null, acceptanceCriterion: 'Alt presente.', recommendation: 'Agregar alt.', impact: 'Lectores de pantalla.' }],
        limitations: ['Resolución móvil emulada.']
    };
}

function goodAnalysis() {
    return {
        requirements: [
            { requirementId: 'REQ-001', verdict: 'FAILED', justification: 'La imagen carece de alternativa textual.' },
            { requirementId: 'REQ-003', verdict: 'PASSED', justification: 'La búsqueda filtró el servicio esperado.' }
        ],
        criteria: [{ criterionId: 'WCAG-1.1.1', explanation: 'Incumplimiento de texto alternativo confirmado.' }],
        defects: [{ defectId: 'DEF-001', analysis: 'Impacta a lectores de pantalla.' }],
        risks: ['Barrera para usuarios con lector de pantalla.'],
        executiveSummary: 'Una funcionalidad falla por accesibilidad.',
        releaseRecommendation: 'NOT_RECOMMENDED',
        releaseJustification: 'Debe corregirse la imagen antes de liberar.',
        conclusions: ['Corregir la imagen y reevaluar.']
    };
}

test('prepareQualityContext expone requisitos, casos, criterios con procedencia y defectos con detalle', () => {
    const ctx = prepareQualityContext(baseReport());
    assert.equal(ctx.formatVersion, 2);
    assert.equal(ctx.executionHash, 'd'.repeat(64));
    assert.ok(ctx.cases.length === 2 && ctx.cases[0].expected && Array.isArray(ctx.cases[0].rulesViolated));
    const crit = ctx.criteria.find(c => c.criterionId === 'WCAG-4.1.2');
    assert.equal(crit.outcome, 'INSUFFICIENT_EVIDENCE');
    assert.ok(ctx.validCriterionIds.includes('WCAG-1.1.1'));
    assert.ok(ctx.defects[0].elementLabel && ctx.defects[0].acceptanceCriterion);
});

test('validateQualityAnalysis acepta una interpretación coherente y conserva veredictos', () => {
    const ctx = prepareQualityContext(baseReport());
    const v = validateQualityAnalysis(ctx, goodAnalysis());
    assert.equal(v.status, 'VALIDATED_STRUCTURE');
    assert.equal(v.coveredRequirements, 2);
    assert.equal(v.semanticAccuracyVerified, false);
    assert.equal(v.executionHash, 'd'.repeat(64));
});

test('validateQualityAnalysis rechaza cambiar un veredicto o inventar entidades', () => {
    const ctx = prepareQualityContext(baseReport());
    const bad = goodAnalysis(); bad.requirements[0].verdict = 'PASSED';
    assert.throws(() => validateQualityAnalysis(ctx, bad), /no puede cambiar el veredicto/);
    const bad2 = goodAnalysis(); bad2.defects = [{ defectId: 'DEF-999', analysis: 'x' }];
    assert.throws(() => validateQualityAnalysis(ctx, bad2), /Defecto inexistente/);
    const bad3 = goodAnalysis(); bad3.releaseRecommendation = 'RECOMMENDED';
    assert.throws(() => validateQualityAnalysis(ctx, bad3), /debe coincidir/);
});

// --- Precisión del análisis (ajustes finales) ---

function multiDefectReport() {
    const r = baseReport();
    // REQ-001 pasa a tener DOS defectos asociados.
    r.defects.push({ id: 'DEF-002', title: 'Contraste insuficiente', severity: 'MEDIUM', priority: 'HIGH', criterionIds: ['WCAG-1.4.3'], requirementIds: ['REQ-001'], testCaseIds: ['ACC-001'], occurrenceCount: 1, elementLabel: 'un párrafo', recommendation: 'Ajustar contraste.', impact: 'Baja visión.' });
    r.criterionAnalysis.push({ criterionId: 'WCAG-1.4.3', outcome: 'VIOLATION_OBSERVED', provenance: 'DISCOVERED', defectIds: ['DEF-002'] });
    return r;
}

test('prepareQualityContext expone defectCount por requisito', () => {
    const ctx = prepareQualityContext(multiDefectReport());
    const req1 = ctx.requirements.find(r => r.requirementId === 'REQ-001');
    assert.equal(req1.defectCount, 2);
    assert.deepEqual(req1.defectIds.sort(), ['DEF-001', 'DEF-002']);
});

test('Rechaza afirmar que corregir un defecto resuelve un requisito con varios defectos', () => {
    const ctx = prepareQualityContext(multiDefectReport());
    const a = goodAnalysis();
    a.defects.push({ defectId: 'DEF-002', analysis: 'Contraste bajo.' });
    a.requirements[0].justification = 'Corregir este defecto resuelve el requisito por completo.';
    assert.throws(() => validateQualityAnalysis(ctx, a), /no puede afirmar que corregir un defecto resuelve/i);
    // Una justificación que reconoce ambos defectos sí se acepta.
    a.requirements[0].justification = 'El requisito falla por dos defectos (imagen sin alt y contraste); ambos deben corregirse.';
    assert.doesNotThrow(() => validateQualityAnalysis(ctx, a));
});

test('Con criterios de salida no cumplidos, exige recomendar confirmación/regresión y no declararlos cumplidos', () => {
    const ctx = prepareQualityContext(baseReport()); // criteriaStatus NOT_MET
    const a = goodAnalysis();
    a.releaseJustification = 'Los criterios de salida se cumplen y puede liberarse.';
    a.conclusions = ['Todo correcto.'];
    assert.throws(() => validateQualityAnalysis(ctx, a), /criterios de salida/i);
    // Si recomienda confirmación y regresión, se acepta.
    a.releaseJustification = 'No se recomienda liberar: deben corregirse los defectos.';
    a.conclusions = ['Tras corregir, ejecutar pruebas de confirmación y de regresión antes de reevaluar los criterios de salida.'];
    assert.doesNotThrow(() => validateQualityAnalysis(ctx, a));
});

test('El contexto incluye el oráculo y el resultado observado completo de cada caso', () => {
    const ctx = prepareQualityContext(baseReport());
    const acc = ctx.cases.find(c => c.id === 'ACC-001');
    assert.ok('oracle' in acc, 'expone el oráculo del caso');
    assert.ok('observed' in acc, 'expone el resultado observado completo');
});

test('saveQualityAnalysis persiste vinculado al hash y loadQualityAnalysis lo recupera solo si coincide', async t => {
    const root = await mkdtemp(join(tmpdir(), 'quality-')); t.after(() => rm(root, { recursive: true, force: true }));
    const id = '11111111-1111-4111-8111-111111111111';
    const analysis = goodAnalysis();
    const saved = await saveQualityAnalysis(root, { executionId: id, executionHash: 'd'.repeat(64), manifestHash: 'm'.repeat(64), analysis });
    const record = JSON.parse(await readFile(saved.path, 'utf8'));
    assert.equal(record.type, 'QUALITY_ANALYSIS_RECORD');
    // El registro no se escribe dentro del directorio de la corrida (no rompe el sello).
    assert.ok(!saved.path.includes(`${'executions'}`), 'el registro derivado no reside en el árbol de la corrida');
    const loadedOk = await loadQualityAnalysis(root, id, 'd'.repeat(64));
    assert.equal(loadedOk.executiveSummary, analysis.executiveSummary);
    const loadedMismatch = await loadQualityAnalysis(root, id, 'f'.repeat(64));
    assert.equal(loadedMismatch, null, 'no se usa un análisis de otra ejecución');
    const loadedMissing = await loadQualityAnalysis(root, 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'd'.repeat(64));
    assert.equal(loadedMissing, null, 'ausencia devuelve contingencia (null)');
});

test('deriveCriterionAnalysis distingue incumplimiento observado, descubierto y sin evidencia', () => {
    const cases = [{ id: 'ACC-001', plannedCriteria: ['WCAG-4.1.2'], status: 'FAILED' }, { id: 'ACC-003', plannedCriteria: ['WCAG-2.1.1'], status: 'PASSED' }];
    const defects = [{ id: 'DEF-001', criterionIds: ['WCAG-1.1.1'] }, { id: 'DEF-002', criterionIds: ['WCAG-1.4.3'] }];
    const out = deriveCriterionAnalysis({ cases, defects });
    const by = Object.fromEntries(out.map(c => [c.criterionId, c]));
    assert.equal(by['WCAG-1.1.1'].outcome, 'VIOLATION_OBSERVED');
    assert.equal(by['WCAG-1.1.1'].provenance, 'DISCOVERED');
    assert.equal(by['WCAG-1.4.3'].outcome, 'VIOLATION_OBSERVED');
    assert.equal(by['WCAG-4.1.2'].outcome, 'INSUFFICIENT_EVIDENCE');
    assert.equal(by['WCAG-2.1.1'].outcome, 'SATISFIED_WITHIN_SCOPE');
});

test('extractDefectDetail recupera la relación de contraste y colores medibles', () => {
    const detail = extractDefectDetail({
        ruleIds: ['color-contrast'], criterionIds: ['WCAG-1.4.3'], target: [['.low-contrast']],
        observations: [{ html: '<p class="low-contrast">Texto</p>', failureSummary: 'Element has insufficient color contrast of 1.52 (foreground color: #c5cbd0, background color: #f4f7fa, font size: 12.0pt (16px), font weight: normal). Expected contrast ratio of 4.5:1' }]
    });
    assert.equal(detail.measurement.observed, '1.52:1');
    assert.equal(detail.measurement.expected, '4.5:1');
    assert.match(detail.measurement.magnitude, /2\.98/);
    assert.ok(detail.measurement.attributes.some(a => a.includes('#c5cbd0')));
    assert.match(detail.elementLabel, /párrafo|\.low-contrast/);
});
