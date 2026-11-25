import {WEB_TASK_GUIDE,validateWebTask,WEB_TASK_TOOLS} from './web-task.js';
// Contratos v1: el servidor define las condiciones; el modelo solo elige un ID.
// Mantener las definiciones de v1 inmutables al añadir nuevas versiones.
import { getCatalog } from '../requirements/quality-catalog.js';
import { isDeepStrictEqual } from 'node:util';

const specs = {
 ACCESSIBILITY_ZERO_VIOLATIONS: {tools:['scan_accessibility','scan_accessibility_states'],mode:'AUTOMATED',conditions:{scanStatus:'SCANNED',scanAttempted:true,violationRules:0},description:'Cero reglas con infracciones en el estado seleccionado.',limitations:'No certifica criterios WCAG individuales ni conformidad integral; incomplete requiere revisión.'},
 IMAGES_ALT_PRESENT: {tools:['analyze_page'],mode:'AUTOMATED',criteria:['WCAG-1.1.1'],conditions:{analysisStatus:'ANALYZED',minimumImages:1,imagesWithoutAlt:0},description:'Todas las imágenes inventariadas tienen atributo alt.',limitations:'No verifica pertinencia, significado ni totalidad de WCAG 1.1.1.'},
 KEYBOARD_ACTIVATION: {tools:['analyze_keyboard'],mode:'AUTOMATED',criteria:['WCAG-2.1.1'],conditions:{keys:['Enter','Space'],reachability:'REACHED',activationStatus:'PASSED',initialCount:'0',finalCount:'1'},description:'Alcanzar el control por Tab y activar con Enter y Space en contextos independientes.',limitations:'Solo el control de teclado mecánico y el contador; no verifica producto exacto ni toda WCAG 2.1.1.'},
 USABILITY_TASK_GOAL: {tools:['run_usability_tasks'],mode:'AUTOMATED',criteria:['ISO9241-EFFECTIVENESS','ISO25010-INTERACTION'],conditions:{taskStatus:'PASSED',goalAchieved:true,allPlannedActionsCompleted:true},description:'Logro del objetivo técnico de la tarea seleccionada.',limitations:'No mide eficacia, eficiencia o satisfacción humana.'},
 ERROR_REJECTION_RECOVERY: {tools:['analyze_error_recovery'],mode:'AUTOMATED',conditions:{scenarioStatus:'RECOVERED',rejectionVerified:true,recoveryVerified:true},description:'Rechazo y recuperación verificados en el escenario seleccionado.',limitations:'No certifica pertinencia semántica de mensajes ni criterios WCAG individuales.'},
 WALKTHROUGH_GOAL: {tools:['open_walkthrough'],mode:'AI_ASSISTED',criteria:['ISO9241-EFFECTIVENESS','ISO25010-INTERACTION'],conditions:{goalId:'GOAL-CART-001',verificationStatus:'VERIFIED',goalVerified:true,initialCount:0,finalCount:1,expectedProductPresent:true},description:'Agregar exactamente un teclado mecánico al carrito vacío, verificado independientemente.',limitations:'Solo objetivo GOAL-CART-001; no prueba teclado ni experiencia humana.'}
};
const operationKeys={scan_accessibility_states:'scenarios',run_usability_tasks:'taskIds',analyze_error_recovery:'scenarioIds'};
const operationIds={scan_accessibility_states:['INITIAL','SEARCH','EMPTY_SEARCH','CART','INVALID_FORM','SUCCESS'],run_usability_tasks:['USA-001','USA-002','USA-003'],analyze_error_recovery:['REC-001','REC-002']};
export const ORACLE_IDS=Object.freeze([...Object.keys(specs),WEB_TASK_GUIDE.oracleId]);
export function getOracleCatalog(web=false){return [...Object.keys(specs).map(oracleId=>({oracleId,contractVersion:1,...structuredClone(specs[oracleId]),criteria:getCatalog().filter(e=>specs[oracleId].tools.some(t=>e.tools.includes(t))&&(!specs[oracleId].criteria||specs[oracleId].criteria.includes(e.criterion.id))).map(e=>e.criterion.id),requiredEvidence:oracleId==='WALKTHROUGH_GOAL'?'Historial original del recorrido y verificación independiente.':oracleId==='KEYBOARD_ACTIVATION'?'Informe original con cuatro operaciones, trazas de foco y estados de ambas activaciones.':'Informe técnico original y operación seleccionada cuando corresponda, con métricas coherentes.',operations:specs[oracleId].tools.map(tool=>({tool,operationIds:operationIds[tool]??null}))})),...(web?[{...structuredClone(WEB_TASK_GUIDE),criteria:getCatalog().filter(e=>WEB_TASK_TOOLS.some(t=>e.tools.includes(t))).map(e=>e.criterion.id),requiredEvidence:'Secuencia aprobada y observaciones originales de cada paso'}]:[])];}
export function hasStructuredOracle(c){return Object.hasOwn(c?.testData??{},'oracleContract');}
export function buildOracleContract({oracleId,operation,executionMode,criterionIds,acceptanceConditions}){
 if(oracleId===WEB_TASK_GUIDE.oracleId){
  if(executionMode!=='AUTOMATED'||!operation?.args?.targetUrl||!WEB_TASK_TOOLS.includes(operation.tool)||!Array.isArray(criterionIds)||criterionIds.length!==1||!getCatalog().some(e=>e.criterion.id===criterionIds[0]&&e.tools.includes(operation.tool))||!Array.isArray(acceptanceConditions)||acceptanceConditions.length!==1||!acceptanceConditions[0]?.trim())throw new Error('Contrato WEB incompatible');
  return {oracleId,contractVersion:1,tool:operation.tool,operationId:null,conditions:validateWebTask(operation.args.webTask,operation.tool),limitation:WEB_TASK_GUIDE.limitations};
 }
 const spec=Object.hasOwn(specs,oracleId)?specs[oracleId]:null;
 if(!spec||!spec.tools.includes(operation?.tool)||spec.mode!==executionMode)throw new Error('Oráculo desconocido o incompatible con herramienta/modalidad');
 if(!Array.isArray(criterionIds)||criterionIds.length!==1||!getCatalog().some(e=>e.criterion.id===criterionIds[0]&&e.tools.includes(operation.tool))||(spec.criteria&&!spec.criteria.includes(criterionIds[0])))throw new Error('Oráculo incompatible con criterio');
 if(!Array.isArray(acceptanceConditions)||acceptanceConditions.length!==1||typeof acceptanceConditions[0]!=='string'||!acceptanceConditions[0].trim())throw new Error('El oráculo v1 requiere una única condición de aceptación vinculada');
 const key=operationKeys[operation.tool];let operationId=null;
 if(key){const ids=operation.args?.[key];if(!Array.isArray(ids)||ids.length!==1||!operationIds[operation.tool].includes(ids[0]))throw new Error('Operación incompatible con oráculo');operationId=ids[0];}
 if(operation.tool==='open_walkthrough'){if(operation.args?.goalId!=='GOAL-CART-001')throw new Error('Objetivo incompatible con oráculo');operationId=operation.args.goalId;}
 return {oracleId,contractVersion:1,tool:operation.tool,operationId,conditions:structuredClone(spec.conditions),limitation:spec.limitations};
}
export function matchesStructuredOracle(c,oracleId){
 if(!hasStructuredOracle(c))return false;
 try{const contract=c.testData.oracleContract;if(contract?.oracleId!==oracleId)return false;return isDeepStrictEqual(contract,buildOracleContract({oracleId,operation:c.testData.operation,executionMode:c.executionMode,criterionIds:c.criterionIds,acceptanceConditions:c.testData.requirementAnalysis?.acceptanceConditions}));}catch{return false;}
}
