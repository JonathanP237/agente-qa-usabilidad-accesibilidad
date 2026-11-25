import { HEURISTICS, HEURISTIC_SOURCE } from '../usability/heuristic-catalog.js';

export const CATALOG_VERSION = '1.0.0';
const AUTO = 'AUTOMATED', AI = 'AI_ASSISTED', MANUAL = 'MANUAL';
// Estas asociaciones son posibilidades técnicas parciales, no equivalencias normativas.
export const CAPABILITIES = Object.freeze({
  scan_accessibility: {mode:AUTO,scope:'axe-core, estado inicial; reglas automatizables'},
  scan_accessibility_states: {mode:AUTO,scope:'axe-core, seis estados predefinidos del laboratorio'},
  analyze_page: {mode:AUTO,scope:'Inventario DOM/ARIA inicial; candidatos, no veredictos WCAG'},
  analyze_keyboard: {mode:AUTO,scope:'Tab, Shift+Tab y Enter/Espacio del control de teclado mecánico'},
  open_walkthrough: {mode:AI,scope:'Recorrido interactivo click/fill; verificador disponible solo GOAL-CART-001; usar interacción, verificación y cierre'},
  run_usability_tasks: {mode:AUTO,scope:'USA-001 búsqueda, USA-002 carrito, USA-003 compra simulada'},
  calculate_usability_metrics: {mode:AUTO,scope:'Métricas técnicas de una corrida de tareas existente; no usuarios humanos'},
  analyze_error_recovery: {mode:AUTO,scope:'REC-001 correo inválido, REC-002 nombre omitido'},
  prepare_heuristic_review: {mode:AI,scope:'Paquete de recuperación para H01/H05/H09; interpretar y validar con validate_heuristic_review'}
});
const scan=['scan_accessibility','scan_accessibility_states'];
const page=[...scan,'analyze_page'];
const keys=['analyze_keyboard'];
const rec=['analyze_error_recovery'];
const heur=['prepare_heuristic_review'];
const walk=['open_walkthrough'];
const tasks=['run_usability_tasks','calculate_usability_metrics'];
const wcag=[
 ['1.1.1','Contenido no textual','A','non-text-content','Alternativas textuales pertinentes según propósito.',page],
 ['1.3.1','Información y relaciones','A','info-and-relationships','Relaciones y estructura disponibles programáticamente o en texto.',[...page,...rec]],
 ['1.4.3','Contraste mínimo','AA','contrast-minimum','Contraste de texto según tamaño y excepciones aplicables.',scan],
 ['2.1.1','Teclado','A','keyboard','Operación mediante teclado de la funcionalidad aplicable.',keys],
 ['2.1.2','Sin trampa de teclado','A','no-keyboard-trap','Posibilidad de retirar el foco usando teclado.',keys],
 ['2.4.3','Orden del foco','A','focus-order','Secuencia de foco coherente con significado y operación.',keys],
 ['2.4.7','Foco visible','AA','focus-visible','Indicador de foco visible durante navegación por teclado.',keys],
 ['2.4.11','Foco no oculto (mínimo)','AA','focus-not-obscured-minimum','El componente enfocado no queda totalmente oculto por contenido del autor.',keys],
 ['2.5.3','Etiqueta en el nombre','A','label-in-name','El nombre accesible incluye el texto visible de la etiqueta.',page],
 ['3.1.1','Idioma de la página','A','language-of-page','Idioma principal determinable programáticamente.',page],
 ['3.3.1','Identificación de errores','A','error-identification','Identificar y describir en texto los errores detectados.',rec],
 ['3.3.2','Etiquetas o instrucciones','A','labels-or-instructions','Proporcionar etiquetas o instrucciones para entradas.',[...page,...rec]],
 ['3.3.3','Sugerencias ante errores','AA','error-suggestion','Sugerencias de corrección cuando se conocen y son aplicables.',rec],
 ['4.1.2','Nombre, función, valor','A','name-role-value','Exposición programática de nombre, función y estados aplicables.',page],
 ['4.1.3','Mensajes de estado','AA','status-messages','Mensajes de estado disponibles a tecnologías de apoyo sin mover el foco.',[...page,...rec]]
];
function entry(id,standard,reference,name,description,category,conformityLevel,sourceUrl,tools,extraModes=[]){
 return {criterion:{id,standard,reference,name,description,category,conformityLevel,sourceUrl,executionModes:[...new Set([...tools.map(t=>CAPABILITIES[t].mode),...extraModes,MANUAL])]},tools};
}
export function getCatalog(){
 return [
 ...wcag.map(([ref,name,level,anchor,description,tools])=>entry(`WCAG-${ref}`,'WCAG 2.2',ref,name,description,'ACCESSIBILITY',level,`https://www.w3.org/TR/WCAG22/#${anchor}`,tools)),
 ...HEURISTICS.map(h=>entry(h.id,'Heurísticas de Nielsen',h.id,h.name,h.questions.join(' '),'USABILITY','NOT_APPLICABLE',HEURISTIC_SOURCE,['H01','H05','H09'].includes(h.id)?[...heur,...walk]:walk,[AI])),
 entry('ISO25010-INTERACTION','ISO/IEC 25010:2023','Interaction capability','Capacidad de interacción','Característica de calidad del producto; evaluar propiedades de interacción pertinentes al requisito. Referencia conceptual, no reproducción de cláusulas.','USABILITY','NOT_APPLICABLE','https://www.iso.org/standard/78176.html',[...walk,...tasks,...rec]),
 ...[
 ['EFFECTIVENESS','Eficacia','Logro de objetivos en contexto de uso; las tareas automatizadas solo aportan un indicador técnico.',[...tasks,...walk]],
 ['EFFICIENCY','Eficiencia','Recursos empleados respecto a objetivos logrados; duración y acciones automatizadas no son medidas humanas.',tasks],
 ['SATISFACTION','Satisfacción','Experiencia subjetiva; no medible por las herramientas actuales.',[]]
 ].map(([id,name,desc,tools])=>entry(`ISO9241-${id}`,'ISO 9241-11:2018',name,name,desc,'USABILITY','NOT_APPLICABLE','https://www.iso.org/standard/63500.html',tools))
 ];
}
