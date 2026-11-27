// Bloque 3 (corrección) — Derivaciones DETERMINISTAS para el informe CLIENT.
//
// Recupera, desde las evidencias verificadas y los defectos consolidados, la información
// que el informe orientado a decisión necesita sin ruido técnico:
//   - extractDefectDetail: elemento en lenguaje comprensible, comportamiento esperado,
//     resultado observado, magnitud medible (p. ej. relación de contraste, colores,
//     tamaño de texto) y criterio de aceptación de la corrección.
//   - deriveCriterionAnalysis: atribución normativa con PROCEDENCIA explícita
//     (planificado, observado por regla, descubierto, sin evidencia suficiente). Un caso
//     fallido NO implica que todos sus criterios planificados estén incumplidos; el
//     incumplimiento se deriva de reglas/contratos infringidos con evidencia.
//   - summarizeExpected / summarizeObserved: comportamiento esperado y observado por
//     requisito, extraídos de los casos y defectos, para justificar el veredicto.
//
// No altera veredictos, métricas ni evidencias. Si falta información, lo declara en lugar
// de inventarla.

const arr = v => Array.isArray(v) ? v : [];
const norm = s => (typeof s === 'string' ? s : '').replace(/\s+/g, ' ').trim();

// Nombre comprensible del elemento afectado, a partir del/los selector(es) o del HTML.
const ELEMENT_NAMES = {
    img: 'una imagen', a: 'un enlace', button: 'un botón', input: 'un campo de formulario',
    select: 'una lista desplegable', label: 'una etiqueta', p: 'un párrafo de texto',
    h1: 'un encabezado', h2: 'un encabezado', h3: 'un encabezado', nav: 'un bloque de navegación'
};
function flattenSelectors(target) {
    const out = [];
    const walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (typeof v === 'string') out.push(v); };
    walk(target);
    return out;
}
export function elementLabel(target, html) {
    const selectors = flattenSelectors(target);
    const sel = selectors[0];
    if (html && /^\s*<\s*([a-z0-9]+)/i.test(html)) {
        const tag = html.match(/^\s*<\s*([a-z0-9]+)/i)[1].toLowerCase();
        const name = ELEMENT_NAMES[tag];
        if (name) return sel ? `${name} (${sel})` : name;
    }
    if (sel) {
        const tagPart = sel.replace(/[.#\[].*$/, '').toLowerCase();
        const name = ELEMENT_NAMES[tagPart];
        if (name) return `${name} (${sel})`;
        return `el elemento ${sel}`;
    }
    return 'el elemento afectado';
}

// Extrae la relación de contraste, colores y tamaño de un resumen de axe color-contrast.
function parseContrast(failureSummary) {
    const s = norm(failureSummary);
    const ratio = s.match(/contrast of ([\d.]+)/i);
    const expected = s.match(/Expected contrast ratio of ([\d.]+:1|[\d.]+)/i);
    const fg = s.match(/foreground color:\s*(#[0-9a-f]{3,8})/i);
    const bg = s.match(/background color:\s*(#[0-9a-f]{3,8})/i);
    const size = s.match(/font size:\s*([\d.]+pt(?:\s*\([^)]*\))?)/i);
    const weight = s.match(/font weight:\s*([a-z0-9]+)/i);
    if (!ratio) return null;
    return {
        observedRatio: ratio[1],
        expectedRatio: expected ? expected[1].replace(/:1$/, '') : null,
        foreground: fg ? fg[1] : null,
        background: bg ? bg[1] : null,
        fontSize: size ? norm(size[1]) : null,
        fontWeight: weight ? norm(weight[1]) : null
    };
}

// Detalle por naturaleza de defecto. Reutiliza las observaciones consolidadas (con html,
// failureSummary y contractObservation) sin volcar JSON crudo.
export function extractDefectDetail({ ruleIds, criterionIds, target, observations }) {
    const rules = arr(ruleIds), crit = arr(criterionIds), obs = arr(observations);
    const html = obs.map(o => o.html).find(Boolean) ?? null;
    const label = elementLabel(target, html);

    if (rules.includes('color-contrast') || crit.includes('WCAG-1.4.3')) {
        const c = obs.map(o => parseContrast(o.failureSummary)).find(Boolean);
        const measurement = c
            ? {
                metric: 'Relación de contraste',
                observed: `${c.observedRatio}:1`,
                expected: c.expectedRatio ? `${c.expectedRatio}:1` : 'mínimo normativo',
                magnitude: c.expectedRatio ? `${(Number(c.expectedRatio) - Number(c.observedRatio)).toFixed(2)} por debajo del mínimo` : null,
                attributes: [c.foreground ? `texto ${c.foreground}` : null, c.background ? `fondo ${c.background}` : null, c.fontSize ? `tamaño ${c.fontSize}` : null, c.fontWeight ? `peso ${c.fontWeight}` : null].filter(Boolean)
            }
            : null;
        return {
            elementLabel: label,
            expected: `El texto debe alcanzar al menos la relación de contraste mínima exigida${c?.expectedRatio ? ` (${c.expectedRatio}:1)` : ''} respecto a su fondo.`,
            observed: c ? `El texto presenta una relación de contraste de ${c.observedRatio}:1${c.foreground && c.background ? ` (color ${c.foreground} sobre fondo ${c.background})` : ''}, insuficiente para su tamaño.` : 'El texto presenta contraste insuficiente respecto a su fondo.',
            measurement,
            acceptanceCriterion: `Tras la corrección, ${label} debe alcanzar una relación de contraste de al menos ${c?.expectedRatio ? `${c.expectedRatio}:1` : '4.5:1'} (o el mínimo aplicable según tamaño) y el escaneo no debe reportar la regla de contraste.`
        };
    }

    if (rules.includes('image-alt') || crit.includes('WCAG-1.1.1')) {
        return {
            elementLabel: label,
            expected: 'Cada imagen con significado debe ofrecer una alternativa textual (atributo alt) o declararse decorativa.',
            observed: `Se encontró ${label} sin atributo alt ni nombre accesible equivalente${html ? `: ${norm(html).slice(0, 120)}` : ''}.`,
            measurement: null,
            acceptanceCriterion: `Tras la corrección, ${label} debe tener un alt descriptivo (o alt vacío si es decorativa) y el escaneo no debe reportar imágenes sin alternativa textual.`
        };
    }

    // Fallo de contrato WEB u otros: usa la observación de contrato si existe.
    const contract = obs.map(o => o.contractObservation).find(Boolean) ?? null;
    return {
        elementLabel: label,
        expected: 'El comportamiento o atributo evaluado debe cumplir el criterio indicado dentro del alcance.',
        observed: obs.map(o => norm(o.failureSummary)).find(Boolean) ?? 'Se observó un incumplimiento del criterio indicado.',
        measurement: contract && typeof contract === 'object' ? { metric: 'Observación', observed: Object.entries(contract).map(([k, v]) => `${k}: ${v}`).join(', '), expected: null, magnitude: null, attributes: [] } : null,
        acceptanceCriterion: `Tras la corrección, ${label} debe satisfacer el criterio evaluado y la comprobación correspondiente debe pasar.`
    };
}

// Nombre legible de criterio (compartido con client-report para texto de cumplimiento).
export const CRITERION_NAMES = {
    'WCAG-1.1.1': 'Contenido no textual (texto alternativo)',
    'WCAG-1.3.1': 'Información y relaciones',
    'WCAG-1.4.3': 'Contraste mínimo',
    'WCAG-2.1.1': 'Operable por teclado',
    'WCAG-3.3.1': 'Identificación de errores',
    'WCAG-3.3.2': 'Etiquetas o instrucciones',
    'WCAG-4.1.2': 'Nombre, función, valor',
    'ISO9241-EFFECTIVENESS': 'Eficacia (ISO 9241-11)',
    'ISO25010-INTERACTION': 'Capacidad de interacción (ISO/IEC 25010)'
};

// Atribución normativa con procedencia. Distingue:
//  - PLANNED: criterio referenciado en el plan para un caso.
//  - OBSERVED_VIOLATION: criterio con incumplimiento respaldado por una regla/contrato
//    infringido con evidencia (proviene de los defectos consolidados).
//  - DISCOVERED: incumplimiento observado por una regla no referenciada en el plan.
//  - SATISFIED_WITHIN_SCOPE: criterio planificado cuyos casos pasaron sin violación.
//  - INSUFFICIENT_EVIDENCE: criterio planificado cuyo caso falló, pero sin una regla que
//    confirme el incumplimiento de ESE criterio (no se afirma incumplimiento sin evidencia).
export function deriveCriterionAnalysis({ cases, defects }) {
    const casesList = arr(cases), defs = arr(defects);
    // Criterios planificados y estado agregado de sus casos.
    const planned = new Map();
    for (const c of casesList) for (const crit of arr(c.plannedCriteria)) {
        if (!planned.has(crit)) planned.set(crit, []);
        planned.get(crit).push(c.status);
    }
    // Criterios con incumplimiento observado (respaldados por defectos) y sus defectos.
    const violated = new Map();
    for (const d of defs) for (const crit of arr(d.criterionIds)) {
        if (!violated.has(crit)) violated.set(crit, []);
        violated.get(crit).push(d.id);
    }
    const all = new Set([...planned.keys(), ...violated.keys()]);
    const out = [];
    for (const criterionId of all) {
        const isPlanned = planned.has(criterionId);
        const isViolated = violated.has(criterionId);
        const statuses = planned.get(criterionId) ?? [];
        let outcome, provenance;
        if (isViolated) {
            outcome = 'VIOLATION_OBSERVED';
            provenance = isPlanned ? 'PLANNED_AND_OBSERVED' : 'DISCOVERED';
        } else if (isPlanned && statuses.length && statuses.every(s => s === 'PASSED')) {
            outcome = 'SATISFIED_WITHIN_SCOPE';
            provenance = 'PLANNED';
        } else if (isPlanned && statuses.includes('FAILED')) {
            // El caso falló, pero ninguna regla confirma el incumplimiento de este criterio.
            outcome = 'INSUFFICIENT_EVIDENCE';
            provenance = 'PLANNED';
        } else {
            outcome = 'PARTIAL';
            provenance = 'PLANNED';
        }
        out.push({ criterionId, outcome, provenance, defectIds: violated.get(criterionId) ?? [] });
    }
    // Orden estable: incumplimientos primero, luego por id.
    const rank = { VIOLATION_OBSERVED: 0, INSUFFICIENT_EVIDENCE: 1, PARTIAL: 2, SATISFIED_WITHIN_SCOPE: 3 };
    out.sort((a, b) => (rank[a.outcome] - rank[b.outcome]) || a.criterionId.localeCompare(b.criterionId));
    return out;
}

// Comportamiento esperado agregado por requisito, de los resultados esperados de sus casos.
export function summarizeExpected(cases) {
    const expected = [...new Set(arr(cases).map(c => norm(c.expected)).filter(Boolean))];
    if (!expected.length) return 'No se registró un resultado esperado explícito para los casos de este requisito.';
    // Usa el texto más informativo (el más largo) como descripción representativa.
    return expected.sort((a, b) => b.length - a.length)[0];
}

// Comportamiento observado agregado por requisito, de veredictos, motivos y defectos.
export function summarizeObserved(cases, linkedDefects) {
    const list = arr(cases), defs = arr(linkedDefects);
    if (!list.length) return 'No se ejecutaron casos que evalúen este requisito.';
    const failed = list.filter(c => c.status === 'FAILED');
    if (!failed.length && list.every(c => c.status === 'PASSED')) {
        return 'Todas las comprobaciones asociadas se observaron conforme a lo esperado en el alcance evaluado.';
    }
    if (failed.length) {
        const reasons = [...new Set(failed.map(c => norm(c.reason)).filter(Boolean))];
        const defectDesc = defs.map(d => norm(d.clientObserved ?? d.actualResult ?? d.description)).find(Boolean);
        return defectDesc ?? reasons[0] ?? 'Al menos una comprobación no se cumplió.';
    }
    return 'Algunas comprobaciones no concluyeron (error, bloqueo o resultado no concluyente).';
}
