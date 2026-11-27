// Bloque 2.2/2.3 — Consolidación y clasificación AUTOMÁTICA de defectos (sin triage manual).
//
// Toma el paquete de hallazgos reconstruido desde las evidencias verificadas de una
// corrida finalizada (buildTriagePacket) y produce DEFECTOS LÓGICOS ÚNICOS sin
// intervención humana. Separa explícitamente las capas del modelo pedido:
//   caso de prueba -> veredicto técnico -> hallazgo (grupo) -> observación -> defecto lógico -> evidencia
//
// Identidad del defecto lógico: (producto+página, criterio normativo, elemento afectado,
// naturaleza del problema). NO usa el id del caso, la resolución ni la herramienta como
// identidad. Un mismo problema detectado por varias herramientas/resoluciones/casos se
// registra UNA sola vez, agregando todas sus observaciones, criterios, casos, herramientas,
// resoluciones y evidencias como trazabilidad.
//
// No fusiona hallazgos de criterio o elemento distintos aunque incumplan la misma norma.
// No confunde errores internos de ejecución con defectos del producto (solo consume grupos
// de hallazgos del producto ya reconstruidos de evidencias FAILED).
//
// La clasificación (severidad/prioridad) es determinista y transparente; es una propuesta
// automática del motor, NO una confirmación humana. La revisión humana es opcional y no
// bloquea nada.

import { hashObject } from '../utils/hash.js';

const demand = (v, m) => { if (!v) throw new Error(m); };
const sorted = v => [...new Set(v)].sort();

// Normaliza el/los selector(es) de un grupo a una clave estable de elemento.
// target puede ser ['img'] o [['.low-contrast']] según el consolidador; se aplana.
function elementKey(target) {
    const flat = JSON.stringify(target ?? null);
    return flat;
}

// Naturaleza del problema: se deriva del criterio normativo principal. Dos hallazgos
// con el mismo criterio y el mismo elemento se consideran el mismo problema lógico.
// El ruleId (image-alt, color-contrast, WEB-CONTRACT-*) NO entra en la identidad: un
// mismo problema puede detectarse por regla axe y por contrato WEB a la vez.
function primaryCriterion(group) {
    return (group.criterionIds && group.criterionIds[0]) || group.ruleId;
}

// Política determinista de severidad. El impacto axe (critical/serious/...) y la
// obligatoriedad/prioridad del requisito informan la propuesta, pero el impacto axe
// NO se traduce automáticamente (critical->CRITICAL). Regla transparente y acotada.
function proposeSeverity({ impacts, mandatory }) {
    const has = i => impacts.includes(i);
    if (has('critical')) return mandatory ? 'HIGH' : 'MEDIUM';
    if (has('serious')) return 'MEDIUM';
    if (has('moderate')) return 'MEDIUM';
    return 'LOW';
}
function proposePriority({ mandatory, requirementPriority }) {
    // Un requisito obligatorio de prioridad alta eleva la prioridad del defecto.
    if (mandatory && requirementPriority === 'HIGH') return 'HIGH';
    if (requirementPriority === 'HIGH') return 'HIGH';
    if (requirementPriority === 'LOW') return 'LOW';
    return 'MEDIUM';
}

// Recomendación y descripción deterministas por regla conocida; genérico en otros casos.
function describe(ruleIds, criterionIds, target) {
    const sel = Array.isArray(target) ? JSON.stringify(target) : String(target);
    if (ruleIds.includes('image-alt') || criterionIds.includes('WCAG-1.1.1')) {
        return {
            title: 'Imagen sin alternativa textual',
            nature: 'MISSING_TEXT_ALTERNATIVE',
            description: `Se detectó una imagen sin atributo alt ni nombre accesible equivalente (${sel}). Corresponde al criterio de contenido no textual.`,
            recommendation: 'Agregar un atributo alt descriptivo a la imagen, o declararla decorativa con alt vacío o role="presentation" para que las tecnologías de apoyo la omitan.',
            userImpact: 'Las personas que usan lectores de pantalla no reciben ninguna alternativa para el contenido de la imagen; la información que transmite queda inaccesible.'
        };
    }
    if (ruleIds.includes('color-contrast') || criterionIds.includes('WCAG-1.4.3')) {
        return {
            title: 'Contraste de color insuficiente',
            nature: 'INSUFFICIENT_CONTRAST',
            description: `Se detectó texto con contraste de color insuficiente respecto a su fondo (${sel}).`,
            recommendation: 'Ajustar el color del texto o del fondo para alcanzar al menos la relación de contraste mínima exigida por el criterio aplicable.',
            userImpact: 'Las personas con baja visión o en condiciones de iluminación adversas pueden no poder leer el texto afectado.'
        };
    }
    return {
        title: `Incumplimiento de ${criterionIds.join(', ') || ruleIds.join(', ')}`,
        nature: 'OTHER',
        description: `Se detectó un incumplimiento en el elemento ${sel} asociado a ${criterionIds.join(', ') || ruleIds.join(', ')}.`,
        recommendation: 'Revisar el elemento afectado y corregir el incumplimiento del criterio indicado.',
        userImpact: 'Puede afectar la accesibilidad o usabilidad del elemento para algunos usuarios.'
    };
}

// Consolida los grupos del paquete en defectos lógicos únicos y los clasifica.
// plan: plan de pruebas de la corrida (para mapear caso->requisito y prioridad/obligatoriedad).
export function consolidateDefects(packet, { plan } = {}) {
    demand(packet && Array.isArray(packet.groups), 'Paquete de hallazgos inválido');
    const requirements = plan?.requirements ?? [];
    const reqById = new Map(requirements.map(r => [r.id, r]));
    // Mapa caso -> requisitos, derivado del plan (fuente de verdad de la trazabilidad).
    const reqByCase = new Map((plan?.testCases ?? []).map(c => [c.id, c.requirementIds ?? []]));

    // Agrupa por identidad lógica: pageUrl + criterio principal + elemento.
    const logical = new Map();
    for (const g of packet.groups) {
        const criterion = primaryCriterion(g);
        const key = JSON.stringify([g.pageUrl, criterion, elementKey(g.target)]);
        if (!logical.has(key)) logical.set(key, { pageUrl: g.pageUrl, criterion, target: g.target, groups: [] });
        logical.get(key).groups.push(g);
    }

    const defects = [];
    let n = 0;
    for (const { pageUrl, criterion, target, groups } of logical.values()) {
        // Trazabilidad agregada de todos los grupos del mismo problema lógico.
        const observations = groups.flatMap(g => g.observations.map(o => ({
            testCaseId: o.testCaseId, device: o.device, scenarioId: o.scenarioId,
            evidenceId: o.evidenceId, sha256: o.sha256, sourceInvocationId: o.sourceInvocationId,
            ruleId: g.ruleId, detectionMethod: g.engineVersion === 'WEB_CONTRACT_V1' ? 'WEB_CONTRACT' : 'AXE_SCAN',
            impact: o.impact ?? null, html: o.html ?? null, failureSummary: o.failureSummary ?? null,
            contractObservation: o.contractObservation ?? null
        })));
        const ruleIds = sorted(groups.map(g => g.ruleId));
        const criterionIds = sorted(groups.flatMap(g => g.criterionIds ?? []));
        const testCaseIds = sorted(observations.map(o => o.testCaseId));
        const devices = sorted(observations.map(o => o.device).filter(Boolean));
        const detectionMethods = sorted(observations.map(o => o.detectionMethod));
        const impacts = sorted(observations.map(o => o.impact).filter(Boolean));
        const evidenceIds = sorted(observations.map(o => o.evidenceId));
        // Requisitos afectados: derivados de los casos asociados vía el plan (caso -> requirementIds).
        const affectedReq = sorted(testCaseIds.flatMap(tc => reqByCase.get(tc) ?? []));
        const reqMeta = affectedReq.map(id => reqById.get(id)).filter(Boolean);
        const mandatory = reqMeta.some(r => r.mandatory);
        const requirementPriority = reqMeta.some(r => r.priority === 'HIGH') ? 'HIGH' : reqMeta.some(r => r.priority === 'MEDIUM') ? 'MEDIUM' : (reqMeta[0]?.priority ?? 'MEDIUM');
        const info = describe(ruleIds, criterionIds, target);
        const severity = proposeSeverity({ impacts, mandatory });
        const priority = proposePriority({ mandatory, requirementPriority });
        n += 1;
        const body = {
            id: `DEF-${String(n).padStart(3, '0')}`,
            title: info.title,
            nature: info.nature,
            status: 'AUTO_CLASSIFIED', // propuesta automática, no confirmación humana
            classification: 'AUTOMATIC',
            severity, priority,
            pageUrl,
            criterionIds: criterionIds.length ? criterionIds : [criterion],
            ruleIds,
            detectionMethods,
            testCaseIds,
            requirementIds: affectedReq,
            devices,
            occurrenceCount: observations.length,
            target,
            description: info.description,
            impact: info.userImpact,
            recommendation: info.recommendation,
            observedImpacts: impacts,
            evidenceIds,
            observations
        };
        defects.push(body);
    }
    // Orden estable por severidad y luego por id.
    const order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
    defects.sort((a, b) => (order[a.severity] - order[b.severity]) || a.id.localeCompare(b.id));
    // Re-numera tras ordenar para ids estables por severidad.
    defects.forEach((d, i) => { d.id = `DEF-${String(i + 1).padStart(3, '0')}`; });

    const severityDistribution = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const d of defects) severityDistribution[d.severity]++;

    return {
        type: 'AUTO_DEFECT_CONSOLIDATION',
        formatVersion: 1,
        executionId: packet.executionId,
        planId: packet.planId,
        planHash: packet.planHash,
        productVersion: packet.productVersion,
        defects,
        uniqueDefectCount: defects.length,
        severityDistribution,
        failedCases: packet.failedCases ?? [],
        limitations: [
            'Consolidación automática por identidad lógica (página, criterio, elemento); no sustituye el juicio humano sobre causa raíz.',
            'La clasificación de severidad y prioridad es una propuesta determinista, no una confirmación humana.',
            'Solo cubre hallazgos reconstruibles de evidencias verificadas de casos FAILED; no demuestra conformidad normativa integral.'
        ]
    };
}
