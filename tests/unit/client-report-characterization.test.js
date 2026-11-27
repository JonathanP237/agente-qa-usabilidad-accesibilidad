// Bloque 3 — El informe CLIENT fue rediseñado para la toma de decisiones. Estas pruebas,
// que en la Fase 0 CARACTERIZABAN la DEUDA (el informe exponía ruido técnico), se actualizan
// al comportamiento intencionalmente cambiado: el informe CLIENT ya NO expone nombres
// internos de herramienta/oráculo ni vuelca el resultado técnico observado. El ruido técnico
// se conserva en el informe TECHNICAL. No se eliminan pruebas: se invierte su aserción para
// reflejar la deuda saldada y evitar ocultar regresiones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clientBlocks, renderClientMarkdown, renderClientHtml } from '../../core/reporting/client-report.js';

// Objeto `report` con la forma que produce buildReport() en modo CLIENT (Bloque 3),
// incluyendo requirementAnalysis y criterionAnalysis deterministas.
function sampleReport() {
    return {
        productName: 'Producto de prueba', productVersion: '2.0.0', planName: 'Plan de prueba', planId: 'PLAN-123',
        executionId: '11111111-1111-4111-8111-111111111111', manifestHash: 'a'.repeat(64),
        objective: 'Verificar requisitos de ejemplo.',
        scope: { baseUrl: 'http://127.0.0.1:8080/', includedPages: ['/'], excludedPages: [], limitations: [] },
        decision: { acknowledgement: 'CLOSE_RECORD_WITH_UNMET_CRITERIA', reviewer: 'Revisor', closedAt: '2026-01-01T00:00:00Z', reason: 'Prueba' },
        sourceFiles: [],
        cases: [{
            id: 'ACC-001', title: 'Escaneo de accesibilidad', requirements: ['REQ-001'], plannedCriteria: ['WCAG-4.1.2'],
            device: 'desktop', priority: 'HIGH', mandatory: true, mode: 'AUTOMATED', tool: 'scan_accessibility', oracle: 'ACCESSIBILITY_ZERO_VIOLATIONS',
            status: 'FAILED', attempted: true, durationMs: 2091.1768, expected: 'Cero infracciones.', reason: 'Se observaron reglas con infracciones.',
            observed: JSON.stringify({ tool: 'scan_accessibility', technicalStatus: 'SCANNED', observation: { violations: { ruleCount: 2 } } }),
            evidenceIds: ['22222222-2222-4222-8222-222222222222']
        }],
        requirementAnalysis: [{ requirementId: 'REQ-001', title: 'Sin infracciones', verdict: 'FAILED', devicesCovered: ['desktop'], evidenceIds: ['22222222-2222-4222-8222-222222222222'], expected: 'El escaneo no reporta infracciones.', observed: 'Se detectó una imagen sin alternativa textual.', defectIds: ['DEF-001'], cases: [{ id: 'ACC-001', device: 'desktop', status: 'FAILED', reason: 'Se observaron reglas con infracciones.', expected: 'El escaneo no reporta infracciones.' }] }],
        criterionAnalysis: [
            { criterionId: 'WCAG-1.1.1', outcome: 'VIOLATION_OBSERVED', provenance: 'DISCOVERED', defectIds: ['DEF-001'] },
            { criterionId: 'WCAG-4.1.2', outcome: 'INSUFFICIENT_EVIDENCE', provenance: 'PLANNED', defectIds: [] }
        ],
        accessibility: [{ caseId: 'ACC-001', scenario: 'INITIAL', violationRules: 2, violationNodes: 2, passRules: 25, incompleteRules: 0, inapplicableRules: 38, rules: [{ ruleId: 'image-alt', impact: 'critical', nodes: 1, criteria: ['wcag111'] }] }],
        usability: { tasks: [], recovery: [], walkthrough: [], satisfaction: { status: 'NOT_EVALUATED', score: null } },
        defects: [{ id: 'DEF-001', title: 'Imagen sin alternativa textual', status: 'AUTO_CLASSIFIED', severity: 'HIGH', priority: 'HIGH', description: 'Falta texto alternativo.', impact: 'Alto para lectores de pantalla.', criterionIds: ['WCAG-1.1.1'], requirementIds: ['REQ-002'], testCaseIds: ['ACC-001'], occurrenceCount: 2, targets: [['img']], devices: ['desktop', 'mobile'], recommendation: 'Agregar alt.', evidenceIds: ['22222222-2222-4222-8222-222222222222'], elementLabel: 'una imagen (img)', expectedResult: 'Cada imagen con significado debe ofrecer una alternativa textual.', actualResult: 'Se encontró una imagen sin atributo alt.', measurement: null, acceptanceCriterion: 'La imagen debe tener un alt descriptivo y el escaneo no debe reportar imágenes sin alternativa.' }],
        traceability: [{ requirementId: 'REQ-001', title: 'Sin infracciones', cases: [{ id: 'ACC-001', status: 'FAILED', evidenceIds: [] }], status: 'LINKED_CASE_FAILED' }],
        unavailable: [], heuristics: { status: 'NOT_INCLUDED_IN_SEAL' },
        evaluation: {
            criteria: [{ id: 'PASS_RATE', required: 100, observed: 0, status: 'NOT_MET' }],
            criteriaStatus: 'NOT_MET', releaseRecommendation: 'NOT_RECOMMENDED',
            triage: { mode: 'AUTOMATIC_CONSOLIDATION' },
            metrics: { attempted: 1, planned: 1, passed: 0, counts: { FAILED: 1 }, executionRate: 100, passRate: 0, casesWithVerifiedEvidence: 1 },
            limitations: ['Sin defectos críticos abiertos significa sin críticos registrados en el triage revisado, no ausencia universal.']
        },
        limitations: []
    };
}
const meta = () => ({ generatedAt: '2026-01-01T00:00:00Z', invocationId: '33333333-3333-4333-8333-333333333333', reportHash: 'b'.repeat(64), images: [] });

test('El informe de cliente se genera como bloques, Markdown y HTML con las 12 secciones', () => {
    const blocks = clientBlocks(sampleReport(), meta());
    assert.ok(Array.isArray(blocks) && blocks.length > 0);
    const headings = blocks.filter(b => b.kind === 'heading').map(b => b.text);
    assert.ok(headings.some(h => h.startsWith('1.')) && headings.some(h => h.startsWith('11.')), 'incluye resumen ejecutivo y recomendación de liberación');
    const md = renderClientMarkdown(sampleReport(), meta());
    assert.ok(md.includes('# Informe de evaluación'));
    const html = renderClientHtml(sampleReport(), meta());
    assert.ok(html.includes('<svg'), 'incluye al menos una gráfica SVG');
});

// DEUDA SALDADA (Bloque 3): el informe CLIENT ya NO expone el nombre interno de la herramienta.
test('El informe de cliente ya no expone el nombre interno de la herramienta', () => {
    const html = renderClientHtml(sampleReport(), meta());
    const mdUnescaped = renderClientMarkdown(sampleReport(), meta()).replace(/\\/g, '');
    assert.ok(!html.includes('scan_accessibility'), 'el nombre interno de la herramienta no debe aparecer en CLIENT');
    assert.ok(!mdUnescaped.includes('scan_accessibility'), 'tampoco en el Markdown');
});

test('El informe de cliente ya no expone el identificador interno del oráculo', () => {
    const html = renderClientHtml(sampleReport(), meta());
    assert.ok(!html.includes('ACCESSIBILITY_ZERO_VIOLATIONS'), 'el identificador del oráculo no debe aparecer en CLIENT');
});

test('El informe de cliente ya no vuelca el resultado técnico observado', () => {
    const html = renderClientHtml(sampleReport(), meta());
    assert.ok(!html.includes('technicalStatus'), 'el observedResult técnico no debe volcarse en CLIENT');
});

test('El informe de cliente justifica cada requisito y lista defectos únicos una sola vez', () => {
    const md = renderClientMarkdown(sampleReport(), meta());
    assert.ok(md.includes('REQ-001'), 'cada requisito aparece con su análisis');
    assert.ok(md.includes('DEF-001') && md.includes('Imagen sin alternativa textual'), 'el defecto único aparece');
    // El defecto aparece una sola vez como entrada principal (id en encabezado de subsección).
    const occurrences = (md.match(/DEF-001 —/g) || []).length;
    assert.ok(occurrences >= 1 && occurrences <= 2, 'el defecto único no se repite excesivamente');
});

// --- Correcciones acotadas del informe CLIENT ---

test('Atribución normativa: no declara incumplimiento de un criterio planificado sin evidencia', () => {
    const md = renderClientMarkdown(sampleReport(), meta());
    // WCAG-4.1.2 estaba referenciado en el plan pero ninguna regla lo confirma: sin evidencia suficiente.
    assert.match(md, /WCAG-4\.1\.2/);
    assert.match(md, /4\.1\.2.*\n?.*Sin evidencia suficiente|Sin evidencia suficiente/s, 'WCAG-4.1.2 no se declara incumplido sin evidencia');
    const html = renderClientHtml(sampleReport(), meta());
    assert.ok(!/4\.1\.2[^<]*Incumplimiento observado/.test(html.replace(/\s+/g, ' ')), 'no atribuye incumplimiento a WCAG-4.1.2');
});

test('Incluye criterios descubiertos por las reglas aunque no estén en el plan', () => {
    const md = renderClientMarkdown(sampleReport(), meta());
    assert.match(md, /WCAG-1\.1\.1/, 'el criterio descubierto aparece');
    assert.match(md, /descubierto durante la ejecución/, 'se marca su procedencia descubierta');
});

test('Justificación por requisito basada en comportamiento esperado y observado', () => {
    const md = renderClientMarkdown(sampleReport(), meta());
    assert.match(md, /Comportamiento esperado:/);
    assert.match(md, /Comportamiento observado:/);
});

test('Defectos conservan elemento legible, criterio de aceptación y sin JSON crudo de selectores', () => {
    const md = renderClientMarkdown(sampleReport(), meta());
    assert.match(md, /una imagen/, 'elemento en lenguaje comprensible');
    assert.match(md, /Criterio de aceptación/, 'incluye criterio de aceptación en acciones');
    assert.ok(!md.includes('["img"]') && !md.includes('[\\"img\\"]'), 'no vuelca el arreglo JSON del selector');
});

test('Gráficas: porcentajes con un decimal y barras por requisito con casos aprobados/asociados', () => {
    const md = renderClientMarkdown(sampleReport(), meta());
    assert.match(md, /0,0 %/, 'porcentaje con un decimal en formato español');
    assert.match(md, /REQ-001 \(0\/1\)/, 'muestra aprobados sobre asociados, no un valor fijo de 1');
    const html = renderClientHtml(sampleReport(), meta());
    const svgCount = (html.match(/<svg/g) || []).length;
    assert.ok(svgCount >= 3, 'incluye varias gráficas interpretadas');
});

test('Conserva veredictos y métricas deterministas sin alterarlos', () => {
    const r = sampleReport();
    const md = renderClientMarkdown(r, meta());
    assert.equal(r.evaluation.metrics.passRate, 0, 'no muta las métricas de entrada');
    assert.match(md, /No recomendada/);
    assert.match(md, /Fallido/);
});

test('Limitaciones del flujo automático sin referencias obsoletas al triage ni al sello', () => {
    const md = renderClientMarkdown(sampleReport(), meta());
    const limitsSection = md.split('## 12. Limitaciones')[1] ?? '';
    assert.ok(!/triage revisado|sello v2|PNG externos|hash/i.test(limitsSection), 'sin ruido técnico ni triage en limitaciones del flujo automático');
    assert.match(limitsSection, /resolución emulada/, 'conserva limitaciones reales de cobertura');
});

test('Integración IA: usa la interpretación validada cuando está presente', () => {
    const r = sampleReport();
    r.quality = {
        executiveSummary: 'RESUMEN IA DE PRUEBA.',
        requirements: [{ requirementId: 'REQ-001', verdict: 'FAILED', justification: 'JUSTIFICACIÓN IA.' }],
        criteria: [{ criterionId: 'WCAG-1.1.1', explanation: 'EXPLICACIÓN IA.' }],
        defects: [{ defectId: 'DEF-001', analysis: 'ANÁLISIS IA DEL DEFECTO.' }],
        conclusions: ['CONCLUSIÓN IA.'], releaseRecommendation: 'NOT_RECOMMENDED', releaseJustification: 'JUSTIFICACIÓN DE LIBERACIÓN IA.'
    };
    const md = renderClientMarkdown(r, meta());
    assert.match(md, /RESUMEN IA DE PRUEBA/);
    assert.match(md, /JUSTIFICACIÓN IA/);
    assert.match(md, /EXPLICACIÓN IA/);
    assert.match(md, /ANÁLISIS IA DEL DEFECTO/);
    assert.match(md, /incorpora un análisis interpretativo asistido por IA/);
});

test('Sin IA, declara explícitamente el uso del análisis determinista de contingencia', () => {
    const md = renderClientMarkdown(sampleReport(), meta());
    assert.match(md, /análisis determinista de contingencia/);
});

// --- Ajustes finales de presentación ---

test('La recomendación de liberación se presenta en su propio bloque, no en una tarjeta numérica', () => {
    const html = renderClientHtml(sampleReport(), meta());
    assert.match(html, /class="banner[^"]*"[^>]*>.*Recomendación de liberación/s, 'recomendación en banner propio');
    // La fila de KPI numéricos no debe contener la recomendación.
    const kpis = html.match(/<div class="kpis">[\s\S]*?<\/div><\/div>/)?.[0] ?? html.match(/<div class="kpis">[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? '';
    assert.ok(!/Recomendación de liberación/.test(kpis), 'la recomendación no está entre los KPI numéricos');
});

test('Las gráficas porcentuales usan escala fija 0–100 (barra de fondo al 100 %)', () => {
    const html = renderClientHtml(sampleReport(), meta());
    // El SVG de escala fija dibuja una barra de fondo gris y un eje con "100 %".
    assert.match(html, /fill="#eef2f6"/, 'barra de fondo de escala fija presente');
    assert.match(html, />100 %<\/text>/, 'eje marca el 100 % como tope fijo');
});

test('Formato numérico español consistente (coma decimal)', () => {
    const md = renderClientMarkdown(sampleReport(), meta());
    assert.ok(!/\d\.\d %/.test(md), 'no usa punto decimal en porcentajes');
    assert.match(md, /\d+,\d %/, 'usa coma decimal');
});

test('Incluye comparación gráfica medición observada vs umbral cuando hay medición cuantitativa', () => {
    const r = sampleReport();
    r.defects[0].measurement = { metric: 'Relación de contraste', observed: '1.52:1', expected: '4.5:1', magnitude: '2.98 por debajo del mínimo', attributes: ['texto #c5cbd0', 'fondo #f4f7fa'] };
    const html = renderClientHtml(r, meta());
    assert.match(html, /observado vs mínimo exigido/, 'añade gráfica de comparación');
    assert.match(html, /Mínimo exigido/, 'muestra la barra del umbral');
});
