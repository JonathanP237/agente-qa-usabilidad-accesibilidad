// Fase 1 (ampliación) — Caracterización del error de usabilidad observado en uso real:
//   "USA-001 (run_usability_tasks): Comprobación web inválida"
//
// Origen comprobado por código: core/execution/web-task.js:27, en validateWebTask.
// El mensaje 'Comprobación web inválida' se lanza cuando, para un paso con
// kind !== 'action', falla  s.kind==='check' && sel(s.selector). sel() usa el
// regex de web-task.js:10, que admite SOLO selectores CSS simples SIN combinadores
// ni espacios (etiqueta, #id, .clase, [attr], [attr="valor"] concatenados).
//
// Estas pruebas reproducen de forma CONTROLADA cada condición que produce ese
// mensaje y las condiciones vecinas, para distinguir causas. NO modifican el
// validador; documentan su comportamiento actual (contrato de entrada).
//
// Corresponde a un ERROR OPERATIVO del agente al construir argumentos (categoría
// VALIDATION/CONTRACT), NO a un defecto del producto. El mensaje aparece antes de
// ejecutar el navegador: es un rechazo de contrato de la tarea web.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWebTask, WEB_TASK_GUIDE } from '../../core/execution/web-task.js';

const action = (over = {}) => ({ kind: 'action', action: 'fill', selector: '#search', value: 'Documentos', ...over });
const check = (over = {}) => ({ kind: 'check', check: 'countVisible', selector: '[data-service]', expected: 1, ...over });

test('CARACTERIZACIÓN: una secuencia válida de run_usability_tasks no lanza', () => {
    const task = { sequence: [action(), check()] };
    assert.doesNotThrow(() => validateWebTask(task, 'run_usability_tasks'));
});

// CAUSA RAÍZ REPRODUCIDA del mensaje observado: selector con combinador/espacio
// (descendiente) en un paso de comprobación. Es exactamente "#cards article".
test('REPRODUCE: selector con espacio/combinador en un check produce "Comprobación web inválida"', () => {
    const task = { sequence: [action(), check({ selector: '#cards article' })] };
    assert.throws(() => validateWebTask(task, 'run_usability_tasks'), /Comprobación web inválida/);
});

test('REPRODUCE: selector con combinador ">" en un check produce "Comprobación web inválida"', () => {
    const task = { sequence: [action(), check({ selector: '#cards>article' })] };
    assert.throws(() => validateWebTask(task, 'run_usability_tasks'), /Comprobación web inválida/);
});

test('REPRODUCE: un paso no-acción sin kind:"check" produce "Comprobación web inválida"', () => {
    // kind distinto de 'action' y de 'check' cae en la rama else y falla sel()+kind.
    const task = { sequence: [action(), { kind: 'assert', selector: '[data-service]' }] };
    assert.throws(() => validateWebTask(task, 'run_usability_tasks'), /Comprobación web inválida/);
});

test('REPRODUCE: selector XPath en un check produce "Comprobación web inválida"', () => {
    const task = { sequence: [action(), check({ selector: '//div[@id="cards"]' })] };
    assert.throws(() => validateWebTask(task, 'run_usability_tasks'), /Comprobación web inválida/);
});

// DISTINCIÓN de mensajes vecinos: el mismo selector inválido en una ACCIÓN de
// click/fill produce OTRO mensaje, no "Comprobación web inválida".
test('DISTINGUE: selector con espacio en un click produce "Selector click inválido", no el de comprobación', () => {
    const task = { sequence: [{ kind: 'action', action: 'click', selector: 'button[type="submit"] span' }, check()] };
    assert.throws(() => validateWebTask(task, 'run_usability_tasks'), /Selector click inválido/);
});

test('DISTINGUE: selector válido pero check con campos equivocados produce "Comprobación inválida" (sin selector válido entra a la rama de tipo)', () => {
    // selector válido, pero textContains sin expected -> 'Comprobación inválida' (rama de tipo), distinta del selector.
    const task = { sequence: [action(), { kind: 'check', check: 'textContains', selector: '#cards' }] };
    assert.throws(() => validateWebTask(task, 'run_usability_tasks'), /Comprobación inválida/);
});

test('CONTRATO: el guía declara los checks válidos y selectores simples', () => {
    assert.deepEqual(WEB_TASK_GUIDE.checks, ['visible', 'hidden', 'countVisible', 'textContains', 'valueEquals', 'attributeEquals', 'focused']);
    // Selector simple admitido:
    assert.doesNotThrow(() => validateWebTask({ sequence: [action(), check({ selector: '[data-service]' })] }, 'run_usability_tasks'));
    assert.doesNotThrow(() => validateWebTask({ sequence: [action(), check({ selector: '#cards' })] }, 'run_usability_tasks'));
});

// Fase 1 (bloque 2): el error de contrato es ACCIONABLE sin flexibilizar la validación.
test('ACCIONABLE: el rechazo de selector en check conserva la frase base y añade campos estructurados', () => {
    let caught;
    try { validateWebTask({ sequence: [action(), check({ selector: '#cards article' })] }, 'run_usability_tasks'); }
    catch (e) { caught = e; }
    assert.ok(caught, 'debe lanzar');
    assert.match(caught.message, /Comprobación web inválida/, 'conserva la frase histórica (compatibilidad)');
    assert.equal(caught.code, 'WEB_CHECK_SELECTOR_INVALID', 'código de error identificable');
    assert.equal(caught.field, 'selector', 'campo incompatible');
    assert.equal(caught.retryable, false, 'no reintentar con los mismos argumentos');
    assert.ok(typeof caught.constraint === 'string' && caught.constraint.includes('sin combinadores'), 'explica la restricción');
    assert.match(caught.message, /Reintentar con los mismos argumentos: no/, 'indica que no debe reintentarse igual');
});

test('ACCIONABLE: el rechazo de selector en click también es estructurado y distinto del de comprobación', () => {
    let caught;
    try { validateWebTask({ sequence: [{ kind: 'action', action: 'click', selector: 'button span' }, check()] }, 'run_usability_tasks'); }
    catch (e) { caught = e; }
    assert.match(caught.message, /Selector click inválido/);
    assert.equal(caught.code, 'WEB_SELECTOR_INVALID');
    assert.equal(caught.retryable, false);
});
