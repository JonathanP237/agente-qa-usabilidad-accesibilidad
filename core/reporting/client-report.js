// Bloque 3 (corrección) — Informe CLIENT orientado a la toma de decisiones.
//
// Secciones diferenciadas (sin repetir párrafos entre ellas):
//   1 Resumen ejecutivo · 2 Objetivo y alcance · 3 Indicadores y gráficas ·
//   4 Análisis por requisito (esperado vs observado) · 5 Cumplimiento normativo (con
//   procedencia) · 6 Defectos (descripción, evidencia, explicación, magnitud medible) ·
//   7 Riesgos (consecuencias, usuarios, alcance) · 8 Acciones correctivas (actividad +
//   criterio de aceptación) · 9 Criterios de salida · 10 Conclusiones (síntesis) ·
//   11 Recomendación de liberación (decisión) · 12 Limitaciones.
//
// Consume opcionalmente un análisis de calidad validado (report.quality). Si no existe,
// genera texto determinista de contingencia, identificado como tal, sin bloquear.
// Las gráficas SVG salen solo de métricas deterministas; no ocultan casos no ejecutados.

import { CRITERION_NAMES } from './client-analysis.js';

const arr = v => Array.isArray(v) ? v : [];
const esc = v => (v == null ? '' : String(v)).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = v => (v == null ? '' : String(v)).replace(/[\\`|\[\]*_#!~]/g, c => '\\' + c).replace(/[\r\n]+/g, ' ');
// Formato numérico español consistente (coma decimal, punto de millares).
const numEs = (v, dec = 1) => Number.isFinite(v) ? v.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : 'No disponible';
const numEsInt = v => Number.isFinite(v) ? v.toLocaleString('es-ES') : 'No disponible';
const pct = v => Number.isFinite(v) ? `${numEs(v, 1)} %` : 'No disponible';
const STATUS_ES = { PASSED: 'Aprobado', FAILED: 'Fallido', ERROR: 'Error', INCONCLUSIVE: 'Inconcluso', BLOCKED: 'Bloqueado', NOT_APPLICABLE: 'No aplicable', MANUAL_REQUIRED: 'Requiere revisión manual', DESIGNED: 'No ejecutado', READY: 'No ejecutado', PARTIAL: 'Parcial', NOT_EVALUATED: 'No evaluado', MET: 'Cumplido', NOT_MET: 'No cumplido', UNKNOWN: 'Indeterminado', CRITICAL: 'Crítica', HIGH: 'Alta', MEDIUM: 'Media', LOW: 'Baja', NOT_RECOMMENDED: 'No recomendada', CRITERIA_MET_REQUIRES_EXTERNAL_DECISION: 'Criterios cumplidos; decisión externa', NOT_EVALUABLE: 'No evaluable', VIOLATION_OBSERVED: 'Incumplimiento observado', SATISFIED_WITHIN_SCOPE: 'Satisfecho en el alcance', INSUFFICIENT_EVIDENCE: 'Sin evidencia suficiente' };
const es = v => STATUS_ES[v] ?? (v == null ? 'No disponible' : String(v));
const PROVENANCE_ES = { PLANNED: 'referenciado en el plan', PLANNED_AND_OBSERVED: 'referenciado en el plan y confirmado por una regla', DISCOVERED: 'descubierto durante la ejecución', };
const critName = id => CRITERION_NAMES[id] ? `${id} — ${CRITERION_NAMES[id]}` : id;
const DEVICE_ES = { desktop: 'escritorio', mobile: 'móvil' };
const deviceEs = d => DEVICE_ES[d] ?? d;
const devicesEs = list => arr(list).map(deviceEs).join(' y ') || 'el alcance definido';
// Fecha legible en español a partir de un ISO; conserva el original si no es parseable.
const dateEs = v => { const d = new Date(v); return Number.isNaN(d.getTime()) ? (v ?? 'No disponible') : d.toLocaleString('es-CO', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };

// Gráfica de barras SVG con título, etiquetas, valores y color semántico por estado.
// scale fijo (p. ej. 100) para gráficas porcentuales: las barras NO se reescalan al máximo
// observado, de modo que 100 % llena el ancho completo y los porcentajes son comparables.
function barChart(title, items, scale) {
    const known = items.filter(x => Number.isFinite(x.value) && x.value >= 0);
    const max = Number.isFinite(scale) && scale > 0 ? scale : Math.max(1, ...known.map(x => x.value));
    const BAR_W = 300, X0 = 200;
    const h = known.length * 34 + 20 + (Number.isFinite(scale) ? 16 : 0);
    const color = s => s === 'good' ? '#16804b' : s === 'bad' ? '#bd3347' : s === 'warn' ? '#ac6707' : s === 'high' ? '#bd3347' : s === 'medium' ? '#ac6707' : s === 'low' ? '#4a6b1f' : '#356d98';
    const bars = known.map((x, i) => {
        const y = 10 + i * 34, w = Math.round(Math.min(x.value, max) / max * BAR_W);
        const valText = x.display ?? x.value;
        return `<text x="2" y="${y + 15}" font-size="12" fill="#202f40">${esc(x.label)}</text>` +
            (Number.isFinite(scale) ? `<rect x="${X0}" y="${y}" width="${BAR_W}" height="20" rx="3" fill="#eef2f6"></rect>` : '') +
            `<rect x="${X0}" y="${y}" width="${w}" height="20" rx="3" fill="${color(x.status)}"></rect>` +
            `<text x="${X0 + BAR_W + 8}" y="${y + 15}" font-size="12" fill="#202f40">${esc(valText)}</text>`;
    }).join('');
    // Eje 0–scale para gráficas de escala fija.
    const axis = Number.isFinite(scale) ? `<text x="${X0}" y="${known.length * 34 + 22}" font-size="10" fill="#6a7c8a">0</text><text x="${X0 + BAR_W - 14}" y="${known.length * 34 + 22}" font-size="10" fill="#6a7c8a">${scale}${title.includes('%') || scale === 100 ? ' %' : ''}</text>` : '';
    return `<figure class="chart"><figcaption>${esc(title)}</figcaption><svg viewBox="0 0 560 ${h}" role="img" aria-label="${esc(title)}">${bars}${axis}</svg></figure>`;
}

const sevOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export function clientBlocks(r, { generatedAt, invocationId, images = [] } = {}) {
    const e = r.evaluation, m = e.metrics, q = r.quality ?? null, b = [];
    const aiUsed = !!q;
    const H = s => b.push({ kind: 'heading', text: s });
    const S = s => b.push({ kind: 'sub', text: s });
    const P = s => b.push({ kind: 'paragraph', text: s });
    const T = (headers, rows, cls) => b.push({ kind: 'table', headers, rows, cls });
    const L = items => { if (arr(items).length) b.push({ kind: 'list', items }); else P('Sin registros.'); };
    const CH = (title, items, interpretation, scale) => { b.push({ kind: 'chart', title, items, scale }); if (interpretation) b.push({ kind: 'caption', text: interpretation }); };

    const reqContext = arr(r.requirementAnalysis);
    const criteria = arr(r.criterionAnalysis);
    const defects = arr(r.defects);
    const devices = [...new Set(r.cases.map(c => c.device).filter(Boolean))];
    const notExecuted = (m.counts.DESIGNED ?? 0) + (m.counts.READY ?? 0) + (m.counts.BLOCKED ?? 0);
    const inconclusive = (m.counts.INCONCLUSIVE ?? 0) + (m.counts.ERROR ?? 0);
    const failedReq = reqContext.filter(x => x.verdict === 'FAILED');
    const okReq = reqContext.filter(x => x.verdict === 'PASSED');
    const aiReq = new Map(arr(q?.requirements).map(x => [x.requirementId, x]));
    const aiCrit = new Map(arr(q?.criteria).map(x => [x.criterionId, x]));
    const aiDef = new Map(arr(q?.defects).map(x => [x.defectId, x]));

    // Indicadores destacados numéricos al inicio (tarjetas). La recomendación de liberación
    // se presenta en su propio bloque para no cortar texto dentro de una tarjeta numérica.
    b.push({
        kind: 'kpi', items: [
            { label: 'Casos ejecutados', value: `${numEsInt(m.attempted)} / ${numEsInt(m.planned)}` },
            { label: 'Tasa de aprobación', value: pct(m.passRate), status: m.passRate >= 100 ? 'good' : 'bad' },
            { label: 'Defectos únicos', value: numEsInt(defects.length), status: defects.length ? 'bad' : 'good' }
        ]
    });
    b.push({ kind: 'banner', label: 'Recomendación de liberación', value: es(e.releaseRecommendation), status: e.releaseRecommendation === 'NOT_RECOMMENDED' ? 'bad' : 'good' });

    // 1. Resumen ejecutivo — nombres comprensibles de funcionalidades y problemas.
    H('1. Resumen ejecutivo');
    if (!invocationId) P('Vista previa; no corresponde a una invocación MCP sellada.');
    if (q?.executiveSummary) P(q.executiveSummary);
    else {
        P(`Se evaluaron ${m.attempted} de ${m.planned} casos de prueba en ${devicesEs(devices)}. ${m.passed} resultaron aprobados y ${m.counts.FAILED ?? 0} fallidos (tasa de aprobación ${pct(m.passRate)}). Se identificaron ${defects.length} ${defects.length === 1 ? 'defecto único' : 'defectos únicos'} de calidad.`);
        if (okReq.length) P(`Funcionan correctamente dentro del alcance: ${okReq.map(x => x.title).join('; ')}.`);
        if (failedReq.length) P(`Presentan problemas: ${failedReq.map(x => x.title).join('; ')}. ${defects.length ? `Los problemas se concentran en ${defects.map(d => d.title.toLowerCase()).join(' y ')}.` : ''}`);
        P(e.releaseRecommendation === 'NOT_RECOMMENDED' ? 'Por los incumplimientos observados, no se recomienda la liberación hasta su corrección.' : 'Revise las secciones siguientes para la decisión de liberación.');
    }

    // 2. Objetivo y alcance
    H('2. Objetivo y alcance');
    T(['Aspecto', 'Detalle'], [
        ['Producto', r.productName ?? r.planName ?? 'No disponible'],
        ['Versión evaluada', r.productVersion],
        ['Objetivo', r.objective],
        ['Dirección evaluada', r.scope?.baseUrl],
        ['Entornos', devices.map(deviceEs).join(', ') || 'No disponible'],
        ['Fecha del informe', dateEs(generatedAt)]
    ]);
    P('El alcance corresponde a las páginas y funcionalidades indicadas; los resultados no se extienden más allá de lo evaluado. El entorno móvil es una resolución emulada.');

    // 3. Indicadores generales de calidad (con gráficas interpretadas)
    H('3. Indicadores generales de calidad');
    T(['Indicador', 'Valor'], [
        ['Casos planificados', numEsInt(m.planned)], ['Casos ejecutados', numEsInt(m.attempted)],
        ['Aprobados', numEsInt(m.passed)], ['Fallidos', numEsInt(m.counts.FAILED ?? 0)],
        ['No ejecutados / bloqueados', numEsInt(notExecuted)], ['Inconclusos / con error', numEsInt(inconclusive)],
        ['Tasa de ejecución', pct(m.executionRate)], ['Tasa de aprobación', pct(m.passRate)],
        ['Defectos únicos', numEsInt(defects.length)]
    ]);
    CH('Distribución de veredictos', Object.entries(m.counts).filter(([, v]) => v > 0).map(([k, v]) => ({ label: es(k), value: v, status: k === 'PASSED' ? 'good' : k === 'FAILED' ? 'bad' : 'warn' })),
        `De ${m.attempted} casos ejecutados, ${m.passed} se aprobaron y ${m.counts.FAILED ?? 0} fallaron. ${inconclusive || notExecuted ? 'Hay casos sin veredicto concluyente que también se contabilizan.' : 'No hubo casos sin veredicto concluyente.'}`);
    // Aprobación por categoría de prueba (ACC = accesibilidad, USA = usabilidad).
    const catOf = id => /^ACC/i.test(id) ? 'Accesibilidad' : /^USA/i.test(id) ? 'Usabilidad' : 'Otros';
    const byCat = {};
    for (const c of r.cases) { const k = catOf(c.id); (byCat[k] ??= { total: 0, passed: 0 }); byCat[k].total++; if (c.status === 'PASSED') byCat[k].passed++; }
    const catItems = Object.entries(byCat).map(([k, v]) => ({ label: `${k} (${v.passed}/${v.total})`, value: v.total ? +(v.passed / v.total * 100).toFixed(1) : 0, display: pct(v.total ? v.passed / v.total * 100 : 0), status: v.passed === v.total ? 'good' : 'bad' }));
    const worstCat = [...Object.entries(byCat)].sort((a, bb) => (a[1].passed / a[1].total) - (bb[1].passed / bb[1].total))[0];
    CH('Aprobación por categoría de prueba', catItems,
        worstCat ? `${worstCat[0]} concentra los fallos con ${numEsInt(worstCat[1].passed)} de ${numEsInt(worstCat[1].total)} casos aprobados (${pct(worstCat[1].total ? worstCat[1].passed / worstCat[1].total * 100 : 0)}); el resto de categorías aprueban por encima de ese nivel.` : 'Aprobación por categoría.', 100);
    if (defects.length) { const hi = defects.filter(d => d.severity === 'CRITICAL' || d.severity === 'HIGH').length; CH('Defectos únicos por severidad', ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map(s => ({ label: es(s), value: defects.filter(d => d.severity === s).length, display: numEsInt(defects.filter(d => d.severity === s).length), status: s === 'CRITICAL' || s === 'HIGH' ? 'high' : s === 'MEDIUM' ? 'medium' : 'low' })).filter(x => x.value > 0),
        `De ${numEsInt(defects.length)} ${defects.length === 1 ? 'defecto' : 'defectos'}, ${numEsInt(hi)} ${hi === 1 ? 'es de severidad alta o crítica y exige' : 'son de severidad alta o crítica y exigen'} corrección prioritaria; el resto se planifica según impacto.`); }
    // Resultados por entorno (si hay más de uno).
    if (devices.length > 1) {
        const byDev = devices.map(d => { const cs = r.cases.filter(c => c.device === d); const p = cs.filter(c => c.status === 'PASSED').length; return { d, p, total: cs.length, label: `${deviceEs(d)} (${p}/${cs.length})`, value: cs.length ? +(p / cs.length * 100).toFixed(1) : 0, display: pct(cs.length ? p / cs.length * 100 : 0), status: p === cs.length ? 'good' : 'bad' }; });
        const same = new Set(byDev.map(x => x.value)).size === 1;
        CH('Aprobación por entorno', byDev,
            same ? `Escritorio y móvil presentan la misma aprobación (${pct(byDev[0].value)}); los fallos no dependen de la resolución.` : `La aprobación difiere entre entornos (${byDev.map(x => `${deviceEs(x.d)} ${pct(x.value)}`).join(', ')}); revise los fallos específicos de la resolución más baja.`, 100);
    }
    P('Las tasas corresponden a las pruebas automatizadas dentro del alcance; no representan conformidad normativa integral. Los casos no ejecutados, bloqueados o inconclusos se cuentan y no se ocultan.');

    // 4. Análisis de resultados por requisito (esperado vs observado, justificación)
    H('4. Análisis de resultados por requisito');
    T(['Requisito', 'Descripción', 'Resultado', 'Entornos'], reqContext.map(x => [x.requirementId, x.title, es(x.verdict), x.devicesCovered.map(deviceEs).join(', ') || '—']));
    CH('Resultados por requisito (casos aprobados / asociados)', reqContext.map(x => { const total = arr(x.cases).length; const passed = arr(x.cases).filter(c => c.status === 'PASSED').length; return { label: `${x.requirementId} (${passed}/${total})`, value: total ? +(passed / total * 100).toFixed(1) : 0, display: pct(total ? passed / total * 100 : 0), status: x.verdict === 'PASSED' ? 'good' : x.verdict === 'FAILED' ? 'bad' : 'warn' }; }),
        failedReq.length ? `${failedReq.map(x => x.requirementId).join(', ')} no alcanzan el 100 % de aprobación; ${okReq.map(x => x.requirementId).join(', ') || 'los demás requisitos'} aprueban todas sus comprobaciones.` : 'Todos los requisitos aprueban el 100 % de sus casos asociados dentro del alcance.', 100);
    for (const x of reqContext) {
        S(`${x.requirementId} — ${x.title}`);
        const ai = aiReq.get(x.requirementId);
        P(`Resultado dentro del alcance: ${es(x.verdict)} (${x.devicesCovered.map(deviceEs).join(' y ') || 'sin entornos'}).`);
        P(`Comportamiento esperado: ${x.expected ?? 'No disponible.'}`);
        P(`Comportamiento observado: ${x.observed ?? 'No disponible.'}`);
        P(ai?.justification ?? deterministicRequirementJustification(x));
    }

    // 5. Análisis de cumplimiento normativo (con procedencia; no atribuye por caso fallido)
    H('5. Análisis de cumplimiento normativo');
    if (!criteria.length) P('No se registraron criterios normativos vinculados en el alcance.');
    else T(['Criterio', 'Resultado', 'Procedencia'], criteria.map(c => [critName(c.criterionId), es(c.outcome), PROVENANCE_ES[c.provenance] ?? 'referenciado en el plan']));
    for (const c of criteria) {
        S(critName(c.criterionId));
        const ai = aiCrit.get(c.criterionId);
        P(`Resultado de las comprobaciones realizadas: ${es(c.outcome)} (${PROVENANCE_ES[c.provenance] ?? 'referenciado en el plan'}).`);
        if (ai?.explanation) P(ai.explanation);
        else P(defaultCriterionText(c, defects));
    }
    P('Las comprobaciones automatizadas cubren una parte de cada criterio; un caso fallido no implica incumplimiento de todos sus criterios planificados. Solo se declara incumplimiento cuando una regla o contrato lo respalda con evidencia. No se afirma conformidad integral con WCAG, ISO 25010 ni ISO 9241.');

    // 6. Defectos únicos: descripción, evidencia y explicación del incumplimiento (sin JSON crudo)
    H('6. Defectos únicos encontrados');
    if (!defects.length) P('No se identificaron defectos en el alcance evaluado. Esto no demuestra ausencia total de defectos.');
    else {
        T(['Defecto', 'Severidad', 'Elemento', 'Criterio', 'Entornos', 'Ocurrencias'], defects.map(d => [d.id, es(d.severity), d.elementLabel ?? '—', arr(d.criterionIds).map(critName).join('; ') || '—', arr(d.devices).map(deviceEs).join(', ') || '—', numEsInt(d.occurrenceCount)]), 'defects');
        for (const d of defects) {
            S(`${d.id} — ${d.title}`);
            P(d.description);
            const rows = [
                ['Elemento afectado', d.elementLabel ?? '—'],
                ['Comportamiento esperado', d.clientExpected ?? d.expectedResult ?? '—'],
                ['Resultado observado', d.clientObserved ?? d.actualResult ?? '—']
            ];
            if (d.measurement) {
                rows.push(['Medición', `${d.measurement.metric}: observado ${d.measurement.observed}${d.measurement.expected ? `, esperado ${d.measurement.expected}` : ''}`]);
                if (d.measurement.magnitude) rows.push(['Magnitud del incumplimiento', d.measurement.magnitude]);
                if (arr(d.measurement.attributes).length) rows.push(['Detalle', d.measurement.attributes.join('; ')]);
            }
            rows.push(['Criterio aplicable', arr(d.criterionIds).map(critName).join('; ') || '—']);
            T(['Aspecto', 'Detalle'], rows);
            // Comparación gráfica medición observada vs umbral esperado (reutiliza el generador SVG).
            if (d.measurement) {
                const obsN = parseFloat(String(d.measurement.observed).replace(',', '.'));
                const expN = parseFloat(String(d.measurement.expected).replace(',', '.'));
                if (Number.isFinite(obsN) && Number.isFinite(expN) && expN > 0) {
                    CH(`${d.measurement.metric}: observado vs mínimo exigido`, [
                        { label: 'Observado', value: +obsN.toFixed(2), display: numEs(obsN, 2), status: 'bad' },
                        { label: 'Mínimo exigido', value: +expN.toFixed(2), display: numEs(expN, 2), status: 'good' }
                    ], `El valor observado (${numEs(obsN, 2)}) queda por debajo del mínimo exigido (${numEs(expN, 2)}); la corrección debe alcanzar o superar ese umbral.`, +(Math.max(obsN, expN) * 1.1).toFixed(2));
                }
            }
            const ai = aiDef.get(d.id);
            P(`Explicación del incumplimiento: ${ai?.analysis ?? d.impact ?? 'No disponible.'}`);
        }
        P('Cada defecto se registra una sola vez aunque se detecte por varias comprobaciones o entornos; las ocurrencias reflejan las veces que se observó, no defectos distintos.');
    }

    // 7. Impacto y riesgos: consecuencias, usuarios afectados, alcance y prioridad (no repite la descripción)
    H('7. Impacto y riesgos');
    if (q?.risks?.length) L(q.risks);
    else if (defects.length) {
        L(defects.map(d => `${d.title} (prioridad ${es(d.priority).toLowerCase()}): ${d.impact ?? 'afecta la experiencia de uso'} Alcance: ${arr(d.devices).map(deviceEs).join(' y ') || 'el alcance evaluado'}.`));
        const high = defects.filter(d => d.severity === 'CRITICAL' || d.severity === 'HIGH').length;
        P(high ? `Hay ${high} ${high === 1 ? 'defecto' : 'defectos'} de severidad alta o crítica que afectan principalmente a usuarios con discapacidad visual; liberar sin corregirlos incrementa el riesgo de barreras de accesibilidad y de incumplimiento normativo.` : 'Los riesgos se concentran en defectos de severidad media o baja; su impacto es acotado pero debe planificarse su corrección.');
    } else P('No se identificaron riesgos derivados de defectos en el alcance evaluado.');

    // 8. Acciones correctivas priorizadas: actividad propuesta + criterio de aceptación
    H('8. Acciones correctivas priorizadas');
    if (!defects.length) P('No se requieren acciones correctivas derivadas de defectos en el alcance evaluado.');
    else {
        const prioritized = [...defects].sort((a, bb) => sevOrder[a.severity] - sevOrder[bb.severity]);
        T(['#', 'Acción propuesta', 'Defecto', 'Prioridad', 'Criterio de aceptación'], prioritized.map((d, i) => [numEsInt(i + 1), d.recommendation ?? 'Revisar el elemento afectado', d.id, es(d.priority), d.acceptanceCriterion ?? 'La comprobación asociada debe pasar tras la corrección.']), 'actions');
    }

    // 9. Evaluación de criterios de salida
    H('9. Evaluación de criterios de salida');
    const CRIT_ES = { EXECUTION_RATE: 'Tasa de ejecución', PASS_RATE: 'Tasa de aprobación', MANDATORY_HIGH: 'Obligatorios de prioridad alta aprobados', NO_OPEN_CRITICAL_DEFECTS: 'Sin defectos críticos abiertos', REQUIRE_EVIDENCE: 'Evidencia requerida' };
    T(['Criterio', 'Estado'], arr(e.criteria).map(c => [CRIT_ES[c.id] ?? c.id, es(c.status)]));
    P(`Estado global de los criterios de salida: ${es(e.criteriaStatus)}.`);

    // 10. Conclusiones: síntesis analítica y relaciones entre resultados (no enumera requisitos)
    H('10. Conclusiones');
    if (q?.conclusions?.length) L(q.conclusions);
    else {
        const concl = [];
        if (okReq.length && failedReq.length) concl.push(`Las funcionalidades interactivas evaluadas (${okReq.map(x => x.title.toLowerCase()).join(', ')}) cumplen su comportamiento esperado, mientras que los problemas se concentran en la accesibilidad del estado inicial.`);
        else if (okReq.length) concl.push('Las funcionalidades evaluadas cumplen su comportamiento esperado dentro del alcance.');
        if (defects.length) { const sev = [...defects].sort((a, bb) => sevOrder[a.severity] - sevOrder[bb.severity]); concl.push(`Los defectos observados (${sev.map(d => d.title.toLowerCase()).join(' y ')}) son corregibles y están localizados; su corrección debería elevar la tasa de aprobación.`); }
        concl.push(e.criteriaStatus === 'MET' ? 'Los criterios de salida se cumplen en el alcance evaluado; la decisión de liberación corresponde al responsable del producto.' : 'Los criterios de salida no se cumplen por los incumplimientos observados; tras corregir los defectos deben repetirse los casos fallidos y volver a evaluar los criterios.');
        L(concl);
    }

    // 11. Recomendación de liberación: decisión justificada por los criterios de salida
    H('11. Recomendación de liberación');
    P(`Recomendación: ${es(e.releaseRecommendation)}.`);
    P(q?.releaseJustification ?? (e.criteriaStatus === 'MET'
        ? 'Los criterios de salida se cumplen; la decisión final de liberación corresponde al responsable del producto.'
        : `Los criterios de salida no se cumplen (${arr(e.criteria).filter(c => c.status === 'NOT_MET').map(c => CRIT_ES[c.id] ?? c.id).join(', ') || 'ver sección 9'}); se recomienda corregir los defectos y repetir la evaluación antes de liberar.`));
    P('El cierre documental y la verificación de integridad no constituyen una autorización de liberación.');

    // 12. Limitaciones relevantes (coherentes con la modalidad automática vigente)
    H('12. Limitaciones relevantes');
    L(clientLimitations(r));
    if (images.length) { S('Capturas verificadas'); for (const image of images) b.push({ kind: 'image', ...image }); }

    // Nota de procedencia del análisis (al final, no como ruido en el resumen).
    P(aiUsed ? 'Este informe incorpora un análisis interpretativo asistido por IA, validado contra los resultados deterministas; la IA no modifica veredictos, métricas ni evidencias.' : 'Este informe se generó con el análisis determinista de contingencia: no se incorporó una interpretación asistida por IA validada para esta ejecución.');

    return b;
}

// Justificación determinista por requisito (contingencia sin IA), apoyada en esperado/observado.
function deterministicRequirementJustification(r) {
    if (r.verdict === 'PASSED') return `El comportamiento observado coincide con el esperado en ${r.devicesCovered.map(deviceEs).join(' y ') || 'el alcance evaluado'}: todas las comprobaciones asociadas se cumplieron, por lo que el requisito se satisface dentro del alcance.`;
    if (r.verdict === 'FAILED') return `El comportamiento observado no coincide con el esperado: ${r.observed ?? 'una o más comprobaciones no se cumplieron'}. El requisito no se satisface en el alcance evaluado.`;
    if (r.verdict === 'NOT_EVALUATED') return 'No se ejecutaron casos que evalúen este requisito; queda sin evaluar.';
    return 'Cobertura parcial: algunos casos no concluyeron (error, bloqueo o resultado no concluyente). No puede afirmarse cumplimiento ni incumplimiento pleno.';
}

// Texto normativo de contingencia por criterio, coherente con outcome y procedencia.
function defaultCriterionText(c, defects) {
    const linked = arr(defects).filter(d => arr(d.criterionIds).includes(c.criterionId));
    if (c.outcome === 'VIOLATION_OBSERVED') {
        const detail = linked.map(d => d.elementLabel).filter(Boolean)[0];
        return `Se observó un incumplimiento respaldado por evidencia${detail ? ` en ${detail}` : ''}${c.provenance === 'DISCOVERED' ? '; este criterio no estaba referenciado en el plan y se detectó durante la ejecución' : ''}.`;
    }
    if (c.outcome === 'SATISFIED_WITHIN_SCOPE') return 'Las comprobaciones automatizadas realizadas no detectaron incumplimientos de este criterio dentro del alcance evaluado.';
    if (c.outcome === 'INSUFFICIENT_EVIDENCE') return 'El caso asociado falló, pero ninguna regla o contrato confirma el incumplimiento de este criterio; no se afirma incumplimiento sin evidencia específica.';
    return 'La evaluación de este criterio fue parcial o no concluyente dentro del alcance.';
}

// Limitaciones orientadas al cliente: sin referencias al triage revisado ni a bloqueos de
// cierre del flujo histórico; sin detalles de hashes/PNG/sellado (quedan en TECHNICAL).
function clientLimitations(r) {
    const automatic = r.evaluation?.triage?.mode === 'AUTOMATIC_CONSOLIDATION';
    const base = [
        'Los resultados corresponden a comprobaciones automatizadas dentro del alcance evaluado; no miden satisfacción humana ni certifican conformidad normativa integral.',
        'El entorno móvil es una resolución emulada; no sustituye pruebas en dispositivos reales.',
        'Las ocurrencias de un defecto no equivalen a defectos distintos; cada defecto se consolida una sola vez.',
        'La evaluación cubre las páginas y funcionalidades indicadas; no se extiende a navegación entre páginas ni a envíos reales de formularios.'
    ];
    if (!automatic) {
        // Informe histórico (triage manual): conserva compatibilidad con sus limitaciones.
        const legacy = [...arr(r.limitations), ...arr(r.evaluation?.limitations)].filter(x => typeof x === 'string');
        return [...new Set([...base, ...legacy])];
    }
    // Flujo automático: añade solo limitaciones reales de cobertura/evidencia, sin ruido técnico.
    const coverage = [...arr(r.limitations), ...arr(r.evaluation?.limitations)].filter(x => typeof x === 'string'
        && !/triage|revisad|sellad|hash|PNG|liberaci|cierre documental|firma digital/i.test(x));
    return [...new Set([...base, ...coverage])];
}

export function renderClientMarkdown(r, meta) {
    return [`# Informe de evaluación de usabilidad y accesibilidad`, `**${md(r.productName ?? r.planName ?? 'Producto evaluado')} · Versión ${md(r.productVersion)}**`,
    ...clientBlocks(r, meta).map(bl => {
        switch (bl.kind) {
            case 'heading': return `## ${md(bl.text)}`;
            case 'sub': return `### ${md(bl.text)}`;
            case 'paragraph': return md(bl.text);
            case 'caption': return `_${md(bl.text)}_`;
            case 'kpi': return bl.items.map(x => `- **${md(x.label)}:** ${md(x.value)}`).join('\n');
            case 'banner': return `> **${md(bl.label)}:** ${md(bl.value)}`;
            case 'list': return bl.items.map(x => `- ${md(x)}`).join('\n');
            case 'chart': { const items = bl.items.filter(x => Number.isFinite(x.value)); return `**${md(bl.title)}**\n\n${items.length ? items.map(x => `- ${md(x.label)}: ${md(x.display ?? x.value)}`).join('\n') : '- Sin datos'}`; }
            case 'image': return `![${md(bl.caption)}](${bl.filename})`;
            case 'table': return `| ${bl.headers.map(md).join(' | ')} |\n| ${bl.headers.map(() => '---').join(' | ')} |\n${(bl.rows.length ? bl.rows : [bl.headers.map((_, i) => i ? '—' : 'Sin registros')]).map(row => `| ${row.map(md).join(' | ')} |`).join('\n')}`;
        }
    })].join('\n\n') + '\n';
}

export function renderClientHtml(r, meta) {
    const body = clientBlocks(r, meta).map(bl => {
        switch (bl.kind) {
            case 'heading': return `<h2>${esc(bl.text)}</h2>`;
            case 'sub': return `<h3>${esc(bl.text)}</h3>`;
            case 'paragraph': return `<p>${esc(bl.text)}</p>`;
            case 'caption': return `<p class="interp">${esc(bl.text)}</p>`;
            case 'kpi': return `<div class="kpis">${bl.items.map(x => `<div class="kpi ${x.status ?? ''}"><span class="kpi-v">${esc(x.value)}</span><span class="kpi-l">${esc(x.label)}</span></div>`).join('')}</div>`;
            case 'banner': return `<div class="banner ${bl.status ?? ''}"><span class="banner-l">${esc(bl.label)}</span><span class="banner-v">${esc(bl.value)}</span></div>`;
            case 'list': return `<ul>${bl.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
            case 'chart': return barChart(bl.title, bl.items, bl.scale);
            case 'image': return `<figure><img alt="${esc(bl.caption)}" src="data:image/png;base64,${bl.bytes.toString('base64')}"><figcaption>${esc(bl.caption)}</figcaption></figure>`;
            case 'table': return `<table${bl.cls ? ` class="${esc(bl.cls)}"` : ''}><thead><tr>${bl.headers.map(x => `<th scope="col">${esc(x)}</th>`).join('')}</tr></thead><tbody>${(bl.rows.length ? bl.rows : [bl.headers.map((_, i) => i ? '—' : 'Sin registros')]).map(row => `<tr>${row.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        }
    }).join('\n');
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>Informe de evaluación</title><style>@page{size:A4;margin:18mm 16mm}*{box-sizing:border-box}body{font:10.5pt/1.5 Arial,sans-serif;color:#202f40;margin:0;overflow-wrap:anywhere}h1{font-size:23pt;color:#173c54;margin:0 0 4px}h2{font-size:15pt;color:#173c54;border-bottom:2px solid #173c54;padding-bottom:4px;margin:20px 0 9px;break-after:avoid}h3{font-size:11.5pt;color:#1c4a66;margin:12px 0 4px;break-after:avoid}p{margin:5px 0 9px;orphans:3;widows:3}p.interp{color:#496478;font-style:italic;margin:-4px 0 12px}table{border-collapse:collapse;width:100%;margin:7px 0 13px;table-layout:fixed;font-size:9.5pt;break-inside:avoid}th,td{text-align:left;vertical-align:top;border:1px solid #cdd8e0;padding:5px 7px;overflow-wrap:break-word;word-break:normal;hyphens:none}th{background:#e7eef3;color:#173c54}tr{break-inside:avoid}thead{display:table-header-group}
/* Tabla de dos columnas Aspecto/Valor: primera columna angosta. */
table:has(th:nth-child(2):last-child) th:first-child,table:has(th:nth-child(2):last-child) td:first-child{width:30%}
/* Tabla resumen de defectos (6 columnas): anchos ajustados por contenido. */
table.defects th:nth-child(1),table.defects td:nth-child(1){width:10%}
table.defects th:nth-child(2),table.defects td:nth-child(2){width:11%}
table.defects th:nth-child(4),table.defects td:nth-child(4){width:24%}
table.defects th:nth-child(5),table.defects td:nth-child(5){width:16%}
table.defects th:nth-child(6),table.defects td:nth-child(6){width:11%;text-align:right}
/* Tabla de acciones correctivas (5 columnas): índice angosto. */
table.actions th:nth-child(1),table.actions td:nth-child(1){width:5%;text-align:right}
table.actions th:nth-child(4),table.actions td:nth-child(4){width:12%}
ul{margin:5px 0 10px}li{margin:3px 0}.kpis{display:flex;gap:10px;margin:10px 0 12px;flex-wrap:wrap}.kpi{flex:1 1 28%;min-width:120px;border:1px solid #cdd8e0;border-left:5px solid #356d98;border-radius:5px;padding:9px 11px;break-inside:avoid}.kpi.good{border-left-color:#16804b}.kpi.bad{border-left-color:#bd3347}.kpi-v{display:block;font-size:16pt;font-weight:bold;color:#173c54}.kpi-l{display:block;font-size:8.5pt;color:#496478;margin-top:2px}
.banner{display:flex;justify-content:space-between;align-items:center;gap:12px;border:1px solid #cdd8e0;border-left:6px solid #356d98;border-radius:5px;padding:10px 14px;margin:0 0 16px;break-inside:avoid}.banner.good{border-left-color:#16804b;background:#f1f8f3}.banner.bad{border-left-color:#bd3347;background:#fbf2f3}.banner-l{font-size:9.5pt;color:#496478}.banner-v{font-size:13pt;font-weight:bold;color:#173c54;white-space:nowrap}
figure.chart{break-inside:avoid;margin:10px 0}figure.chart figcaption{font-weight:bold;color:#173c54;margin-bottom:4px}svg{max-width:100%;height:auto}h2,h3{break-after:avoid}h3,h3+p,h3+p+table,h3+p+p,h3+p+p+table,figure.chart{break-inside:avoid}figure{break-inside:avoid;margin:10px 0}img{max-width:100%;max-height:170mm;object-fit:contain}figcaption{font-size:9pt;color:#496478}header{border-top:6px solid #173c54;padding:16px 0 12px;border-bottom:1px solid #a6b9c5;margin-bottom:18px}header p{color:#496478;margin:2px 0}</style></head><body><header><p>UXA-QA AGENT · INFORME PARA EL CLIENTE</p><h1>Evaluación de usabilidad y accesibilidad</h1><p>${esc(r.productName ?? r.planName ?? 'Producto evaluado')} · Versión ${esc(r.productVersion)}</p></header>${body}</body></html>`;
}

export async function renderClientPdf(html) {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ headless: true });
    try {
        const ctx = await browser.newContext({ javaScriptEnabled: false, offline: true });
        try {
            const page = await ctx.newPage();
            await page.route('**/*', route => route.abort());
            await page.setContent(html, { waitUntil: 'load', timeout: 30000 });
            return await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:8px;color:#536475;width:100%;text-align:center">UXA-QA Agent · <span class="pageNumber"></span> / <span class="totalPages"></span></div>', margin: { top: '18mm', bottom: '18mm' } });
        } finally { await ctx.close(); }
    } finally { await browser.close(); }
}
