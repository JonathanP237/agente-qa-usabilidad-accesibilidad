import {WEB_TASK_TOOLS,validateWebTask,webTaskVerdict} from './web-task.js';
import {resolvePlanTarget,webPlan,WEB_TOOLS} from '../config/web-target.js';
import { hasStructuredOracle, matchesStructuredOracle } from './oracle-catalog.js';
import { join, resolve } from 'node:path';
import { lstat, readFile } from 'node:fs/promises';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TARGETS={'1.0.0':'http://127.0.0.1:3000/v1/','1.0.1':'http://127.0.0.1:3000/v2/'};
const SPECS={
 scan_accessibility:{folder:'mcp-accessibility',file:'accessibility.json',type:'ACCESSIBILITY_SCAN',ok:'SCANNED'},
 analyze_page:{folder:'mcp-page-analysis',file:'page-analysis.json',type:'PAGE_ANALYSIS',ok:'ANALYZED'},
 scan_accessibility_states:{folder:'mcp-accessibility-states',file:'summary.json',type:'ACCESSIBILITY_STATE_SCAN_BATCH',ok:'SCANNED',key:'scenarios',scopeKey:'scenarios',rowKey:'scenario',recordKey:'scenarioId',ids:['INITIAL','SEARCH','EMPTY_SEARCH','CART','INVALID_FORM','SUCCESS']},
 run_usability_tasks:{folder:'mcp-usability-tasks',file:'summary.json',type:'USABILITY_TASK_SUMMARY',ok:'EXECUTED',key:'taskIds',scopeKey:'ids',rowKey:'task',recordKey:'taskId',recordType:'USABILITY_TASK_EXECUTION',ids:['USA-001','USA-002','USA-003']},
 analyze_error_recovery:{folder:'mcp-error-recovery',file:'summary.json',type:'ERROR_RECOVERY_SUMMARY',ok:'EXECUTED',key:'scenarioIds',scopeKey:'ids',rowKey:'scenario',recordKey:'scenarioId',recordType:'ERROR_RECOVERY_EXECUTION',ids:['REC-001','REC-002']}
};
const demand=(v,m)=>{if(!v)throw new Error(m);};
const one=(a,v)=>Array.isArray(a)&&a.length===1&&a[0]===v;
const count=n=>Number.isSafeInteger(n)&&n>=0;
const known=(t)=>Object.hasOwn(SPECS,t);
export function bindAutomated(plan,c,runners){
 const op=c.testData?.operation,t=op?.tool,a=op?.args,device=c.testData?.device,version=plan.productVersion;
 if(c.executionMode==='AUTOMATED'&&webPlan(plan)&&WEB_TASK_TOOLS.includes(t)&&a?.webTask!==undefined){
  if(typeof runners?.webTask!=='function')return null;
  demand(Object.keys(a).sort().join(',')==='device,headed,targetUrl,version,webTask'&&a.version===version&&a.device===device&&['desktop','mobile'].includes(device)&&a.headed===false&&a.targetUrl===resolvePlanTarget(plan),'Parámetros de tarea web incompatibles');
  validateWebTask(a.webTask,t);return {tool:t,args:structuredClone(a),version,device,id:null,genericWeb:true};
 }
 if(c.executionMode!=='AUTOMATED'||!known(t)||typeof runners?.[t]!=='function')return null;
 const s=SPECS[t], web=webPlan(plan); if(web)demand(WEB_TOOLS.includes(t)&&a?.targetUrl===resolvePlanTarget(plan),'Alcance web incompatible');
 demand(a&&(web||Object.hasOwn(TARGETS,version))&&['desktop','mobile'].includes(device)&&typeof a.headed==='boolean','Parámetros automatizados incompatibles');
 if(!s.key){demand(Object.keys(a).sort().join(',')===(web?'device,headed,targetUrl,version':'device,headed,version')&&a.version===version&&a.device===device,'Parámetros automatizados incompatibles');}
 else{demand(Object.keys(a).sort().join(',')===['versions','devices','headed','collectEvidence',s.key].sort().join(',')&&one(a.versions,version)&&one(a.devices,device)&&typeof a.collectEvidence==='boolean'&&Array.isArray(a[s.key])&&a[s.key].length===1&&s.ids.includes(a[s.key][0]),'Parámetros automatizados incompatibles');}
 return {tool:t,args:structuredClone(a),version,device,id:s.key?a[s.key][0]:null};
}
// Conserva el contenido JSON original dentro de una evidencia autocontenida (no los bytes exactos).
export async function readAutomatedEvidence({binding:b,reply,storageRoot,startedAt,requireDirectory,requireRegularFile,hashObject}){
 if(b.genericWeb){
  demand(reply&&UUID.test(reply.invocationId),'Identificador de tarea inválido');const base=join(storageRoot,'mcp-web-tasks'),dir=join(base,reply.invocationId),path=join(dir,'task.json');
  demand(typeof reply.reportPath==='string'&&resolve(reply.reportPath)===resolve(path),'Ruta de tarea inválida');await requireDirectory(storageRoot);await requireDirectory(base);await requireDirectory(dir);await requireRegularFile(path);
  const stat=await lstat(path);demand(stat.size<=1024*1024,'Informe de tarea demasiado grande');const bytes=await readFile(path);demand(bytes.length<=1024*1024,'Informe de tarea demasiado grande');const report=JSON.parse(bytes.toString('utf8'));const {reportPath,...original}=reply;
  demand(hashObject(report)===hashObject(original)&&report.type==='WEB_TASK_EXECUTION'&&report.source==='MCP_TOOL'&&report.tool===b.tool&&report.version===b.version&&report.device===b.device&&report.targetUrl===b.args.targetUrl&&report.headed===false&&hashObject(report.webTask)===hashObject(b.args.webTask)&&Date.parse(report.startedAt)>=Date.parse(startedAt)&&Date.parse(report.generatedAt)>=Date.parse(report.startedAt),'Identidad de tarea inconsistente');
  return {report,record:null,row:null,content:JSON.stringify({type:'PLAN_WEB_TASK_EVIDENCE',tool:b.tool,report},null,2)};
 }
 const s=SPECS[b.tool];demand(s&&reply&&UUID.test(reply.invocationId),'Identificador de informe inválido');
 const base=join(storageRoot,s.folder),dir=join(base,reply.invocationId),path=join(dir,s.file);
 demand(typeof reply.reportPath==='string'&&resolve(reply.reportPath)===resolve(path),'El informe no corresponde a la ruta autorizada');
 await requireDirectory(storageRoot);await requireDirectory(base);await requireDirectory(dir);
 let remaining=16*1024*1024;
 async function read(p){await requireRegularFile(p);const stat=await lstat(p);demand(stat.size<=remaining,'Informe demasiado grande');const bytes=await readFile(p);demand(bytes.length<=remaining,'Informe demasiado grande');remaining-=bytes.length;return JSON.parse(bytes.toString('utf8'));}
 const report=await read(path),same=(a,b)=>hashObject(a)===hashObject(b);
 demand(report.type===s.type&&report.source==='MCP_TOOL'&&report.invocationId===reply.invocationId&&report.status===reply.status&&report.headed===b.args.headed,'Identidad del informe inconsistente');
 const timestamp=report.generatedAt??report.invocationFinishedAt??report.finishedAt;
 demand(Number.isFinite(Date.parse(timestamp))&&Date.parse(timestamp)>=Date.parse(startedAt),'Informe anterior al intento');
 let record=null,row=null;
 if(!s.key){demand(report.version===b.version&&report.device===b.device&&report.targetUrl===(b.args.targetUrl??TARGETS[b.version])&&report.scenarioId==='INITIAL','Alcance del informe inconsistente');
  if(b.tool==='analyze_page')demand(same(report.summary,reply.summary),'Resumen inconsistente');
  if(b.tool==='scan_accessibility'&&report.status==='SCANNED')demand(count(report.summary?.categories?.violations?.ruleCount)&&report.summary.categories.violations.ruleCount===reply.summary?.violationRules&&report.summary.categories.violations.nodeOccurrences===reply.summary?.violationNodes,'Resumen de escaneo inconsistente');
 }else{
  demand(one(report.scope?.versions,b.version)&&one(report.scope?.devices,b.device)&&one(report.scope?.[s.scopeKey],b.id)&&report.collectEvidence===b.args.collectEvidence&&Array.isArray(report.summary)&&report.summary.length<=1,'Alcance del manifiesto inconsistente');
  if(report.summary.length){row=report.summary[0];const name=`${b.version}-${b.device}-${b.id}.json`;
   demand(row.version===b.version&&row.device===b.device&&row[s.rowKey]===b.id&&row.report===name,'Referencia de operación inconsistente');
   demand(Array.isArray(reply.summary)&&reply.summary.length===1&&Object.entries(reply.summary[0]).every(([k,v])=>Object.hasOwn(row,k)&&same(row[k],v)),'Resumen de operación inconsistente');
   record=await read(join(dir,name));
   demand(record.invocationId===report.invocationId&&record.source==='MCP_TOOL'&&record.version===b.version&&record.device===b.device&&record.targetUrl===TARGETS[b.version]&&record[s.recordKey]===b.id&&record.status===row.status&&(!s.recordType||record.type===s.recordType),'Informe de operación inconsistente');
   if(b.tool==='run_usability_tasks')demand(record.metrics?.goalAchieved===row.goalAchieved&&record.metrics?.attemptedActions===row.attempted&&record.metrics?.completedActions===row.completed,'Métricas de tarea inconsistentes');
   if(b.tool==='analyze_error_recovery')demand(record.metrics?.rejectionVerified===row.rejectionVerified&&record.metrics?.recoveryVerified===row.recoveryVerified,'Métricas de recuperación inconsistentes');
   if(b.tool==='scan_accessibility_states'&&row.status==='SCANNED')demand(record.summary?.categories?.violations?.ruleCount===row.violationRules&&record.summary?.categories?.violations?.nodeOccurrences===row.violationNodes,'Métricas de estado inconsistentes');
  }else demand(report.status==='ERROR'||report.status==='PARTIAL','Operación ausente en informe completado');
 }
 return {report,record,row,content:JSON.stringify({type:'PLAN_AUTOMATED_EVIDENCE',tool:b.tool,manifestOrReport:report,operationReport:record},null,2)};
}
export function automatedContract(b){
 if(!b)return null;
 if(b.tool==='run_usability_tasks')return `La tarea ${b.id} alcanza su objetivo predefinido según el verificador técnico.`;
 if(b.tool==='analyze_error_recovery')return `El escenario ${b.id} verifica el rechazo y la recuperación según el verificador técnico.`;
 if(b.tool==='scan_accessibility'||b.tool==='scan_accessibility_states')return 'El escaneo automatizado del estado evaluado no devuelve reglas con infracciones.';
 if(b.tool==='analyze_page')return 'Todas las imágenes del inventario tienen atributo alt.';
 return null;
}
export function hasAutomatedOracle(c,b){
 if(b?.genericWeb)return matchesStructuredOracle(c,'WEB_UI_ASSERTIONS');
 if(hasStructuredOracle(c)){
  const ids={scan_accessibility:'ACCESSIBILITY_ZERO_VIOLATIONS',scan_accessibility_states:'ACCESSIBILITY_ZERO_VIOLATIONS',analyze_page:'IMAGES_ALT_PRESENT',run_usability_tasks:'USABILITY_TASK_GOAL',analyze_error_recovery:'ERROR_REJECTION_RECOVERY'};
  return Boolean(b&&Object.hasOwn(ids,b.tool)&&b.tool===c.testData.operation?.tool&&b.id===c.testData.oracleContract?.operationId&&matchesStructuredOracle(c,ids[b.tool]));
 }
 const text=automatedContract(b);return text!==null&&c.expectedResult===text&&one(c.testData?.requirementAnalysis?.acceptanceConditions,text);}
// Ningún texto libre se interpreta como un oráculo. Los contratos son explícitos y acotados.
export function automatedVerdict(c,b,stored){
 const {report,record,row}=stored,s=SPECS[b.tool];
 if(b.genericWeb){
  const observedResult=JSON.stringify({tool:b.tool,technicalStatus:report.status,observations:report.observations});
  if(!hasAutomatedOracle(c,b))return {status:'INCONCLUSIVE',reason:'Contrato WEB incompatible',observedResult};
  if(report.error||report.blocked||report.cleanupError)return {status:'ERROR',reason:'Error técnico o restricción de alcance',observedResult};
  const verdict=webTaskVerdict(b.args.webTask,b.tool,report);if(verdict.status!==report.status)return {status:'INCONCLUSIVE',reason:'Veredicto de tarea inconsistente',observedResult};return {...verdict,observedResult};
 }
 if(['ERROR','PARTIAL'].includes(report.status)||record?.status==='ERROR')return {status:'ERROR',reason:'La operación técnica no terminó correctamente.'};
 const observedResult=JSON.stringify({tool:b.tool,technicalStatus:report.status,operationStatus:record?.status??null,observation:row?{status:row.status,goalAchieved:row.goalAchieved??null,rejectionVerified:row.rejectionVerified??null,recoveryVerified:row.recoveryVerified??null,violationRules:row.violationRules??null}:b.tool==='scan_accessibility'?report.summary?.categories??null:report.summary?.metrics??null});
 if(report.status!==s.ok)return {status:'INCONCLUSIVE',reason:'Estado técnico no reconocido.',observedResult};
 const exact=hasAutomatedOracle(c,b);
 if(exact&&['scan_accessibility','scan_accessibility_states'].includes(b.tool)){
  const scan=b.tool==='scan_accessibility_states'?record:report, raw=scan?.rawResults?.violations, n=scan?.summary?.categories?.violations?.ruleCount;
  if(scan?.status==='SCANNED'&&scan.scanAttempted===true&&count(n)&&Array.isArray(raw)&&raw.length===n&&raw.every(r=>Array.isArray(r.nodes))&&raw.reduce((a,r)=>a+r.nodes.length,0)===scan.summary.categories.violations.nodeOccurrences){return n===0?{status:'PASSED',observedResult}:{status:'FAILED',observedResult,reason:'Se observaron reglas con infracciones; no equivale a un veredicto sobre toda WCAG.'};}
 }
 if(exact&&b.tool==='analyze_page'){
  const images=report.results?.result?.analysis?.inventory?.images,n=report.summary?.metrics?.imagesWithoutAlt;
  if(report.analysisAttempted===true&&Array.isArray(images)&&images.length>0&&images.every(i=>typeof i.hasAlt==='boolean')&&count(n)&&images.filter(i=>!i.hasAlt).length===n)return n===0?{status:'PASSED',observedResult}:{status:'FAILED',observedResult,reason:'Se observaron imágenes sin atributo alt.'};
 }
 // Estos contratos solo verifican el objetivo del catálogo, no la totalidad del requisito o criterio.
 if(b.tool==='run_usability_tasks'&&exact){
  if(record?.status==='PASSED'&&record.metrics.goalAchieved===true&&count(row.completed)&&row.completed===row.attempted&&row.completed===record.metrics.plannedActions&&row.completed>0)return {status:'PASSED',observedResult};
  if(record?.status==='FAILED'&&record.metrics.goalAchieved===false)return {status:'FAILED',observedResult,reason:'Objetivo de tarea no alcanzado.'};
 }
 if(b.tool==='analyze_error_recovery'&&exact){
  if(record?.status==='RECOVERED'&&row.rejectionVerified===true&&row.recoveryVerified===true)return {status:'PASSED',observedResult};
  if(record?.status==='REJECTION_NOT_VERIFIED'&&row.rejectionVerified===false||record?.status==='RECOVERY_NOT_VERIFIED'&&row.rejectionVerified===true&&row.recoveryVerified===false)return {status:'FAILED',observedResult,reason:'Rechazo o recuperación no verificados.'};
 }
 return {status:'INCONCLUSIVE',observedResult,reason:'Evidencia técnica conservada; no hay un oráculo concluyente para la condición de aceptación aprobada.'};
}
