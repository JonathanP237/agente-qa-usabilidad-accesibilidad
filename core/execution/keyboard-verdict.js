import { hasStructuredOracle, matchesStructuredOracle } from './oracle-catalog.js';
// Oráculo acotado: no interpreta texto libre ni declara conformidad WCAG.
export const KEYBOARD_EXPECTED = 'Enter y Space devuelven REACHED y PASSED, con contador inicial 0 y final 1.';
export const KEYBOARD_ACCEPTANCE = 'El control se alcanza mediante Tab y Enter o Espacio cambia el contador desde cero a uno.';
export function hasKnownOracle(testCase) {
    if(hasStructuredOracle(testCase))return matchesStructuredOracle(testCase,'KEYBOARD_ACTIVATION');
    const conditions = testCase.testData?.requirementAnalysis?.acceptanceConditions;
    return testCase.expectedResult === KEYBOARD_EXPECTED &&
        testCase.criterionIds.length === 1 && testCase.criterionIds[0] === 'WCAG-2.1.1' &&
        Array.isArray(conditions) && conditions.length === 1 && conditions[0] === KEYBOARD_ACCEPTANCE;
}
const unknown = reason => ({status:'INCONCLUSIVE', reason});
export function keyboardVerdict(testCase, report) {
    if (report?.status === 'ERROR' || report?.status === 'PARTIAL') {
        return {status:'ERROR',reason:'El análisis de teclado no completó las cuatro operaciones.'};
    }
    if (report?.status !== 'ANALYZED' || report.analysisAttempted !== true) return unknown('Estado del análisis inválido o no observado.');
    const s = report.summary;
    if (s?.plannedOperations !== 4 || s.completedOperations !== 4 || s.errorOperations !== 0) return unknown('Cobertura de operaciones inconsistente.');
    const ops = s.operations;
    if (!['forward','backward','enter','space'].every(k=>ops?.[k]?.status==='OBSERVED')) return unknown('Faltan observaciones de teclado.');
    if (!hasKnownOracle(testCase)) return unknown('La condición de aceptación no tiene un oráculo determinista registrado; requiere interpretación adicional.');
    let failed=false, uncertain=false;
    for (const [name,key] of [['enter','Enter'],['space','Space']]) {
        const a=ops[name], raw=report.results?.[name]?.result?.analysis;
        if (a.activationKey!==key || a.expectedAfter!=='1' || !raw || report.results[name].status!=='OBSERVED' ||
            raw.activationKey!==key || raw.expectedAfter!=='1' || raw.targetSelector!=='[data-add="keyboard"]' || raw.observableSelector!=='#cart-count' ||
            !['reachability','activationStatus','before','after'].every(k=>raw[k]===a[k]) || raw.navigation?.stopReason!==a.stopReason ||
            raw.navigation?.targetReached!==(a.reachability==='REACHED')) return unknown('La activación no coincide con la traza original.');
        if (a.before!=='0') {uncertain=true;continue;}
        if (a.reachability==='NOT_REACHED' && a.activationStatus==='NOT_ATTEMPTED' && a.after===null) {
            if (a.stopReason==='DOCUMENT_BOUNDARY') failed=true; else uncertain=true;
        } else if (a.reachability==='REACHED' && a.stopReason==='TARGET_REACHED' && a.activationStatus==='PASSED' && a.after==='1') {
            // Evidencia positiva del contrato técnico.
        } else if (a.reachability==='REACHED' && a.stopReason==='TARGET_REACHED' && a.activationStatus==='FAILED' && typeof a.after==='string' && a.after!=='1') failed=true;
        else uncertain=true;
    }
    const observedResult=JSON.stringify({enter:ops.enter,space:ops.space});
    if(failed) return {status:'FAILED',observedResult,reason:'No se alcanzó el control dentro del recorrido observado o la activación no cambió el contador a uno.'};
    if(uncertain) return {...unknown('Línea base, límite de navegación o resultado insuficiente para emitir veredicto.'),observedResult};
    return {status:'PASSED',observedResult};
}
