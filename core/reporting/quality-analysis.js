// Bloque 3.1/3.2 — Motor de análisis de calidad.
//
// Separa el cálculo DETERMINISTA (veredictos, métricas, agregaciones, criterios de salida,
// trazabilidad por requisito y por criterio normativo) de la INTERPRETACIÓN por IA.
//
// prepareQualityContext(report): produce un contexto estructurado y acotado que el agente
// de Kiro interpreta. No contiene nombres internos de herramienta ni JSON crudo de bajo
// nivel; expone lo necesario para justificar cumplimiento/incumplimiento por requisito y
// por criterio normativo, con referencias de evidencia.
//
// validateQualityAnalysis(context, analysis): valida que la interpretación del agente
// referencia requisitos/criterios/defectos existentes, cubre todos los requisitos, no
// cambia veredictos ni métricas, y respeta los enums de resultado. No verifica la verdad
// semántica del texto (eso es responsabilidad del revisor), pero impide inventar entidades.

const demand = (v, m) => { if (!v) throw new Error(m); };
const arr = v => Array.isArray(v) ? v : [];

// Deriva el veredicto de un requisito a partir de los veredictos de sus casos.
function requirementVerdict(cases) {
    if (!cases.length) return 'NOT_EVALUATED';
    if (cases.some(c => c.status === 'FAILED')) return 'FAILED';
    if (cases.every(c => c.status === 'PASSED')) return 'PASSED';
    if (cases.some(c => ['ERROR', 'INCONCLUSIVE', 'BLOCKED'].includes(c.status))) return 'PARTIAL';
    return 'PARTIAL';
}

// Contexto determinista por requisito: esperado, observado (resumido, sin ruido técnico),
// veredicto dentro del alcance, evidencias y defectos asociados. Incluye defectCount para
// que la interpretación NO afirme que corregir un defecto resuelve el requisito cuando hay
// otros defectos asociados.
function requirementContext(report) {
    const byReq = new Map();
    for (const t of arr(report.traceability)) byReq.set(t.requirementId, { requirementId: t.requirementId, title: t.title, cases: [] });
    for (const c of arr(report.cases)) {
        for (const reqId of arr(c.requirements)) {
            if (!byReq.has(reqId)) byReq.set(reqId, { requirementId: reqId, title: reqId, cases: [] });
            byReq.get(reqId).cases.push({ id: c.id, device: c.device, status: c.status, expected: c.expected, reason: c.reason ?? null, evidenceIds: arr(c.evidenceIds) });
        }
    }
    const defectsByReq = new Map();
    for (const d of arr(report.defects)) for (const reqId of arr(d.requirementIds)) {
        if (!defectsByReq.has(reqId)) defectsByReq.set(reqId, []);
        defectsByReq.get(reqId).push(d.id);
    }
    return [...byReq.values()].map(r => {
        const defectIds = defectsByReq.get(r.requirementId) ?? [];
        return {
            requirementId: r.requirementId,
            title: r.title,
            verdict: requirementVerdict(r.cases),
            devicesCovered: [...new Set(r.cases.map(c => c.device).filter(Boolean))],
            cases: r.cases,
            evidenceIds: [...new Set(r.cases.flatMap(c => c.evidenceIds))],
            defectIds,
            defectCount: defectIds.length
        };
    });
}

// Contexto por criterio normativo con PROCEDENCIA. Reutiliza el análisis determinista ya
// calculado por buildReport (report.criterionAnalysis), que distingue incumplimiento
// observado por regla, criterio descubierto, satisfecho en alcance y sin evidencia
// suficiente. No afirma incumplimiento de un criterio solo porque un caso falló.
function criterionContext(report) {
    return arr(report.criterionAnalysis).map(c => ({
        criterionId: c.criterionId,
        outcome: c.outcome,
        provenance: c.provenance ?? 'PLANNED',
        defectIds: arr(c.defectIds)
    }));
}

// Resumen por caso: esperado, observado (sin ruido técnico), evidencias, reglas infringidas
// y criterios asociados a la evidencia. Da al agente el contexto exigido para interpretar.
function caseContext(report) {
    const rulesByCase = new Map();
    for (const a of arr(report.accessibility)) {
        const list = rulesByCase.get(a.caseId) ?? [];
        for (const r of arr(a.rules)) list.push({ ruleId: r.ruleId, impact: r.impact, nodes: r.nodes, criteria: arr(r.criteria) });
        rulesByCase.set(a.caseId, list);
    }
    return arr(report.cases).map(c => ({
        id: c.id, title: c.title, device: c.device, status: c.status,
        requirementIds: arr(c.requirements), plannedCriteria: arr(c.plannedCriteria),
        oracle: c.oracle ?? null,
        expected: c.expected ?? null, observedSummary: c.reason ?? null,
        observed: summarizeObserved(c.observed), // resultado observado completo, sin ruido técnico
        evidenceIds: arr(c.evidenceIds), rulesViolated: rulesByCase.get(c.id) ?? []
    }));
}

// Aplana el observedResult (JSON o texto) a observaciones legibles clave=valor, para que
// la interpretación use los resultados observados completos en lugar de frases genéricas.
function summarizeObserved(observed) {
    if (observed == null) return null;
    let o = observed;
    if (typeof o === 'string') { try { o = JSON.parse(o); } catch { return o; } }
    if (o && typeof o === 'object' && !Array.isArray(o)) {
        // Omite ruido técnico de bajo nivel; conserva observaciones de comprobaciones.
        const pick = {};
        for (const [k, v] of Object.entries(o)) {
            if (['tool', 'technicalStatus', 'operationStatus'].includes(k)) continue;
            pick[k] = v;
        }
        return Object.keys(pick).length ? pick : null;
    }
    return o;
}

export function prepareQualityContext(report) {
    demand(report && report.evaluation && Array.isArray(report.cases), 'Informe base inválido');
    const m = report.evaluation.metrics;
    const requirements = requirementContext(report);
    const criteria = criterionContext(report);
    const cases = caseContext(report);
    const defects = arr(report.defects).map(d => ({ id: d.id, title: d.title, severity: d.severity, priority: d.priority, criterionIds: arr(d.criterionIds), requirementIds: arr(d.requirementIds), testCaseIds: arr(d.testCaseIds), occurrenceCount: d.occurrenceCount, elementLabel: d.elementLabel ?? null, expectedResult: d.expectedResult ?? null, actualResult: d.actualResult ?? null, measurement: d.measurement ?? null, acceptanceCriterion: d.acceptanceCriterion ?? null, recommendation: d.recommendation, impact: d.impact }));
    return {
        type: 'QUALITY_ANALYSIS_CONTEXT',
        formatVersion: 2,
        executionId: report.executionId,
        executionHash: report.evaluation?.executionHash ?? null,
        productVersion: report.productVersion,
        objective: report.objective ?? null,
        scope: report.scope ?? null,
        metrics: {
            planned: m.planned, attempted: m.attempted, passed: m.passed,
            counts: m.counts, executionRate: m.executionRate, passRate: m.passRate,
            casesWithVerifiedEvidence: m.casesWithVerifiedEvidence
        },
        criteriaStatus: report.evaluation.criteriaStatus,
        releaseRecommendation: report.evaluation.releaseRecommendation,
        exitCriteria: report.evaluation.criteria,
        uniqueDefectCount: defects.length,
        severityDistribution: defects.reduce((a, d) => { a[d.severity] = (a[d.severity] ?? 0) + 1; return a; }, { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 }),
        requirements,
        criteria,
        cases,
        defects,
        limitations: arr(report.limitations),
        // IDs válidos que la interpretación puede referenciar; no puede inventar otros.
        validRequirementIds: requirements.map(r => r.requirementId),
        validCriterionIds: [...new Set(criteria.map(c => c.criterionId))],
        validDefectIds: defects.map(d => d.id),
        guidance: [
            'Interpreta estos datos sin cambiar veredictos ni métricas.',
            'Justifica cada requisito con su comportamiento esperado y observado reales; usa el resultado observado completo (campo observed de cada caso), no frases genéricas cuando el dato esté disponible.',
            'No afirmes que corregir un defecto resuelve completamente un requisito si ese requisito tiene más de un defecto asociado (ver defectCount y defectIds del requisito): la corrección es necesaria pero no suficiente.',
            'Diferencia el acceso por foco de teclado (que un control reciba foco con Tab) de la operabilidad completa por teclado (activación, lectura y uso sin ratón); no presentes uno como el otro.',
            'No afirmes que una prueba demuestra comportamientos que su oráculo no verificó (ver oracle de cada caso); limita las afirmaciones a lo que la comprobación observó.',
            'No garantices que añadir un atributo alt demuestra que la alternativa textual es apropiada: la pertinencia del texto requiere revisión humana.',
            'No asumas que una imagen es informativa o decorativa sin evidencia; si no consta, decláralo como no determinado.',
            'Distingue impactos comprobados (observados en la evidencia) de impactos potenciales (inferidos); etiqueta la diferencia.',
            'No garantices resultados futuros tras aplicar correcciones; recomienda pruebas de confirmación y de regresión antes de declarar que los criterios de salida se cumplen.',
            'Para cada criterio explica qué se comprobó, qué se esperaba y qué se observó; incluye los criterios descubiertos por las reglas (provenance DISCOVERED).',
            'No afirmes incumplimiento de un criterio sin una regla o contrato que lo respalde (outcome INSUFFICIENT_EVIDENCE).',
            'No infieras conformidad normativa integral a partir de comprobaciones automatizadas parciales.',
            'Distingue causas observadas de inferidas. No inventes evidencias ni resultados.'
        ]
    };
}

const REQ_VERDICTS = ['PASSED', 'FAILED', 'PARTIAL', 'NOT_EVALUATED'];

// Valida la interpretación del agente contra el contexto determinista.
export function validateQualityAnalysis(context, analysis) {
    demand(context?.type === 'QUALITY_ANALYSIS_CONTEXT', 'Contexto inválido');
    demand(analysis && typeof analysis === 'object', 'Análisis inválido');
    const validReq = new Set(context.validRequirementIds);
    const validCrit = new Set(context.validCriterionIds);
    const validDef = new Set(context.validDefectIds);
    const verdictByReq = new Map(context.requirements.map(r => [r.requirementId, r.verdict]));
    const defectCountByReq = new Map(context.requirements.map(r => [r.requirementId, r.defectCount ?? 0]));

    const str = (v, max = 4000) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
    // Frase que afirma que corregir UN defecto resuelve/soluciona por completo algo.
    const singleFixResolves = s => /\b(corregir|corregido|corrección|arreglar|solucionar)\b[\s\S]{0,80}\b(este|el|un)\s+defecto[\s\S]{0,80}\b(resuelve|soluciona|satisface|cumple|elimina)\b/i.test(s);
    const reqAnalysis = arr(analysis.requirements);
    // Cobertura: cada requisito del contexto debe tener interpretación.
    demand(reqAnalysis.length === context.requirements.length, 'La interpretación debe cubrir todos los requisitos');
    for (const r of reqAnalysis) {
        demand(validReq.has(r.requirementId), `Requisito inexistente: ${r.requirementId}`);
        demand(REQ_VERDICTS.includes(r.verdict), 'Veredicto de requisito inválido');
        // El veredicto interpretado NO puede contradecir el determinista.
        demand(r.verdict === verdictByReq.get(r.requirementId), `El análisis no puede cambiar el veredicto de ${r.requirementId}`);
        demand(str(r.justification), 'Falta justificación del requisito');
        // No afirmar que corregir un defecto resuelve el requisito si tiene más de uno asociado.
        demand(!((defectCountByReq.get(r.requirementId) ?? 0) > 1 && singleFixResolves(r.justification)),
            `El análisis no puede afirmar que corregir un defecto resuelve ${r.requirementId}: tiene varios defectos asociados`);
    }
    for (const c of arr(analysis.criteria)) demand(validCrit.has(c.criterionId) && str(c.explanation), 'Criterio inexistente o sin explicación');
    for (const d of arr(analysis.defects)) demand(validDef.has(d.defectId) && str(d.analysis, 2000), 'Defecto inexistente o sin análisis');
    // Riesgos y acciones correctivas son opcionales; si se incluyen, deben ser texto acotado.
    for (const x of arr(analysis.risks)) demand(str(x, 1000), 'Riesgo sin descripción válida');
    demand(str(analysis.executiveSummary), 'Falta resumen ejecutivo');
    demand(str(analysis.releaseJustification), 'Falta justificación de la recomendación');
    demand(Array.isArray(analysis.conclusions) && analysis.conclusions.length > 0 && analysis.conclusions.every(x => str(x, 1000)), 'Faltan conclusiones');
    // La recomendación interpretada debe ser coherente con la calculada.
    demand(analysis.releaseRecommendation === context.releaseRecommendation, 'La recomendación interpretada debe coincidir con la calculada por el motor');
    // Cuando los criterios de salida NO se cumplen, la interpretación no puede declararlos
    // cumplidos y debe recomendar pruebas de confirmación/regresión antes de darlos por buenos.
    if (context.criteriaStatus !== 'MET') {
        const narrative = [analysis.releaseJustification, ...arr(analysis.conclusions)].join(' ');
        // Rechaza SOLO afirmaciones directas de cumplimiento. Admite frases negadas o
        // condicionales ("no se cumplen", "antes de establecer que se cumplen", "hasta que...").
        const NEGATION = /\b(no|sin|a[úu]n no|todav[ií]a no|antes de|hasta|para (establecer|declarar|afirmar|confirmar)|una vez|cuando)\b/i;
        const claimsMet = [...narrative.matchAll(/criterios de salida\b([\s\S]{0,40}?)\b(se cumplen|cumplidos|satisfechos)\b/gi)]
            .some(mt => { const pre = narrative.slice(Math.max(0, mt.index - 60), mt.index) + mt[1]; return !NEGATION.test(pre); });
        demand(!claimsMet, 'El análisis no puede declarar cumplidos los criterios de salida cuando el motor indica lo contrario');
        demand(/\b(confirmaci[oó]n|regresi[oó]n|reejecut|re-?ejecut|repetir|reevaluar|volver a (evaluar|probar))\b/i.test(narrative),
            'Con criterios de salida no cumplidos, el análisis debe recomendar pruebas de confirmación y regresión antes de declararlos cumplidos');
    }
    return {
        type: 'QUALITY_ANALYSIS_VALIDATION',
        status: 'VALIDATED_STRUCTURE',
        executionId: context.executionId,
        executionHash: context.executionHash ?? null,
        coveredRequirements: reqAnalysis.length,
        coveredCriteria: arr(analysis.criteria).length,
        coveredDefects: arr(analysis.defects).length,
        coveredRisks: arr(analysis.risks).length,
        semanticAccuracyVerified: false,
        analysis,
        limitations: [
            'Validación estructural y de referencias; no verifica la exactitud semántica del texto interpretativo.',
            'La interpretación no modifica veredictos ni métricas deterministas.'
        ]
    };
}
