import {automatedVerdict,bindAutomated} from './automated-adapters.js';
import {resolvePlanTarget,webPlan} from '../config/web-target.js';
import { randomUUID, createHash } from 'node:crypto';
import { join } from 'node:path';
import { lstat, readFile } from 'node:fs/promises';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const demand=(v,m)=>{if(!v)throw new Error(m);};
const sha=b=>createHash('sha256').update(b).digest('hex');
const LIMITS=['Análisis derivado de las evidencias JSON de una corrida formal; no repite pruebas ni modifica sus veredictos.','Las referencias a capturas no verifican los PNG físicos.','Los hallazgos son candidatos técnicos, no defectos confirmados ni conformidad WCAG.','No se mide satisfacción humana.'];
const TOOLS={accessibility:['scan_accessibility','scan_accessibility_states'],metrics:['run_usability_tasks'],heuristics:['analyze_error_recovery']};
export function createExecutionAnalysis({storageRoot,loadExecution,requireExecutionDirectory,requireRegularFile,requireDirectory,verifyEvidence,writeJsonAtomic,hashObject,consolidateFindings,calculateUsabilityMetrics,prepareHeuristicReview,validateHeuristicReview,recoveryRow,taskRow}){
 async function context(executionId){
  demand(typeof executionId==='string'&&UUID.test(executionId),'Corrida inválida');
  const {execution,plan}=await loadExecution(executionId,storageRoot);
  demand(execution.id===executionId&&['COMPLETED','INTERRUPTED'].includes(execution.status),'Se requiere una corrida finalizada');
  const dir=await requireExecutionDirectory(executionId,storageRoot);
  return {execution,plan,dir};
 }
 async function source(ctx,c,budget){
  const {execution:e,dir}=ctx,r=e.results.find(x=>x.testCaseId===c.id),tool=c.testData.operation.tool;
  if(c.testData.operation.args?.webTask)return {missing:{testCaseId:c.id,caseStatus:r.status,reason:'Tarea WEB declarativa: métricas y heurísticas históricas no aplicables'}};
  demand(r,'Caso sin resultado');
  if(!r.evidenceIds.length)return {missing:{testCaseId:c.id,caseStatus:r.status,reason:'Sin evidencia JSON registrada'}};
  const matches=e.evidences.filter(x=>r.evidenceIds.includes(x.id)&&x.testCaseId===c.id&&x.source==='TOOL'&&x.type==='JSON_REPORT'&&x.producer===tool);
  demand(matches.length===1,'Evidencia técnica inexistente o ambigua');const ev=matches[0];
  demand(UUID.test(ev.id)&&ev.executionId===e.id&&ev.artifactPath===`evidences/${ev.id}.json`,'Ruta o identidad de evidencia inválida');
  await verifyEvidence(e.id,ev,storageRoot);await requireDirectory(join(dir,'evidences'));
  const p=join(dir,'evidences',`${ev.id}.json`);await requireRegularFile(p);const size=(await lstat(p)).size;demand(size<=16*1024*1024&&size<=budget.remaining,'Límite de evidencia excedido');const bytes=await readFile(p);demand(bytes.length<=16*1024*1024&&bytes.length<=budget.remaining&&sha(bytes)===ev.sha256,'Contenido de evidencia modificado');budget.remaining-=bytes.length;
  const x=JSON.parse(bytes.toString('utf8')),m=x.manifestOrReport,o=x.operationReport,a=c.testData.operation.args;
  demand(x.type==='PLAN_AUTOMATED_EVIDENCE'&&x.tool===tool&&m?.source==='MCP_TOOL'&&UUID.test(m.invocationId)&&m.invocationId===ev.metadata?.invocationId&&ev.metadata.version===e.productVersion&&ev.metadata.device===c.testData.device,'Identidad del informe inconsistente');
  const version=e.productVersion,device=c.testData.device,targetUrl=webPlan(ctx.plan)?resolvePlanTarget(ctx.plan):({ '1.0.0':'http://127.0.0.1:3000/v1/','1.0.1':'http://127.0.0.1:3000/v2/'})[version];
  demand(targetUrl,'Versión no autorizada');
  if(tool==='scan_accessibility')demand(m.type==='ACCESSIBILITY_SCAN'&&m.version===version&&m.device===device&&m.targetUrl===targetUrl&&m.scenarioId==='INITIAL'&&o===null,'Escaneo inicial inconsistente');
  else {
   const spec=({scan_accessibility_states:['ACCESSIBILITY_STATE_SCAN_BATCH','scenarios','scenarios','scenario','scenarioId'],run_usability_tasks:['USABILITY_TASK_SUMMARY','taskIds','ids','task','taskId'],analyze_error_recovery:['ERROR_RECOVERY_SUMMARY','scenarioIds','ids','scenario','scenarioId']})[tool];
   const [type,key,scopeKey,rowKey,recordKey]=spec,id=a[key][0],one=(v,w)=>Array.isArray(v)&&v.length===1&&v[0]===w;
   demand(m.type===type&&one(m.scope?.versions,version)&&one(m.scope?.devices,device)&&one(m.scope?.[scopeKey],id)&&Array.isArray(m.summary)&&m.summary.length<=1,'Manifiesto fuera de alcance');
   if(!o){demand(m.summary.length===0&&['ERROR','PARTIAL'].includes(m.status),'Operación ausente');return {missing:{testCaseId:c.id,caseStatus:r.status,reason:'Sin operación técnica persistida'}};}
   const row=m.summary[0],name=`${version}-${device}-${id}.json`;
   demand(m.summary.length===1&&row?.version===version&&row.device===device&&row[rowKey]===id&&row.report===name&&row.status===o.status&&o.source==='MCP_TOOL'&&o.invocationId===m.invocationId&&o.version===version&&o.device===device&&o.targetUrl===targetUrl&&o[recordKey]===id,'Operación fuera de alcance');
   if(tool==='run_usability_tasks')demand(o.type==='USABILITY_TASK_EXECUTION'&&o.measurementMode==='AUTOMATED'&&m.measurementMode==='AUTOMATED'&&hashObject(taskRow(o,name))===hashObject(row),'Resumen de tarea inconsistente');
   if(tool==='analyze_error_recovery')demand(o.type==='ERROR_RECOVERY_EXECUTION'&&o.measurementMode==='AUTOMATED'&&m.measurementMode==='AUTOMATED'&&hashObject(recoveryRow(o,name))===hashObject(row),'Resumen de recuperación inconsistente');
  }
  return {ref:{testCaseId:c.id,caseStatus:r.status,evidenceId:ev.id,sha256:ev.sha256,tool,sourceInvocationId:m.invocationId},manifest:m,operation:o};
 }
 async function collect(executionId,kind,testCaseId){
  const ctx=await context(executionId);const cases=ctx.plan.testCases.filter(c=>TOOLS[kind].includes(c.testData?.operation?.tool)&&c.executionMode==='AUTOMATED'&&(!testCaseId||c.id===testCaseId));
  if(testCaseId)demand(cases.length===1,'Caso incompatible con el análisis');
  demand(cases.length<=64,'Demasiados casos; seleccione un caso');
  const sources=[],missing=[],budget={remaining:64*1024*1024};for(const c of cases){const s=await source(ctx,c,budget);if(s.missing)missing.push(s.missing);else sources.push(s);}
  demand(new Set(sources.map(s=>s.ref.sourceInvocationId)).size===sources.length,'Invocación técnica duplicada');return {ctx,cases,sources,missing};
 }
 async function persist(ctx,type,data){
  const invocationId=randomUUID(),report={type,invocationId,executionId:ctx.execution.id,planId:ctx.execution.planId,planHash:ctx.execution.planHash,productVersion:ctx.execution.productVersion,source:'PLAN_EVIDENCE',generatedAt:new Date().toISOString(),...data,limitations:LIMITS};
  const reportPath=join(storageRoot,'mcp-execution-analysis',invocationId,'analysis.json');await writeJsonAtomic(reportPath,report);return {...report,reportPath};
 }
 async function analyze({executionId,kind,testCaseId}){
  demand(['accessibility','metrics'].includes(kind),'Tipo de análisis inválido');const {ctx,cases,sources,missing}=await collect(executionId,kind,testCaseId);
  let analysis,compact;
  if(kind==='accessibility'){
   const scans=sources.map(s=>({... (s.operation??s.manifest),sourceReport:`evidences/${s.ref.evidenceId}.json`}));
   analysis=consolidateFindings(scans);compact={status:analysis.status,summary:analysis.summary,groupCount:analysis.findings.length,unlocatedCount:analysis.unlocatedFindings.length,groups:analysis.findings.slice(0,5).map(g=>({id:g.id,ruleId:g.ruleId,category:g.category,target:JSON.stringify(g.target??null).length<=1000?g.target:null,occurrenceCount:g.occurrenceCount,scenarios:g.scenarios,devices:g.devices,classification:g.classification})),groupsTruncated:analysis.findings.length>5,limitations:analysis.limitations};
  }else{
   analysis=sources.map(s=>({testCaseId:s.ref.testCaseId,metrics:calculateUsabilityMetrics([s.operation],1)}));compact=analysis.map(x=>({testCaseId:x.testCaseId,status:x.metrics.status,sourceInvocationId:x.metrics.sourceInvocationId,overall:x.metrics.overall,limitations:x.metrics.limitations}));
  }
  const status=!sources.length?'NO_DATA':missing.length|| (kind==='accessibility'&&analysis.status!=='CONSOLIDATED')|| (kind==='metrics'&&analysis.some(x=>x.metrics.status!=='CALCULATED'))?'PARTIAL':'ANALYZED';
  const {analysis:full,...out}=await persist(ctx,'PLAN_EVIDENCE_ANALYSIS',{kind,status,coverage:{selectedCases:cases.length,casesWithSource:sources.length,missingCases:missing.length},sources:sources.map(s=>s.ref),missing,analysis});return {...out,analysis:compact};
 }
 async function packet(executionId,testCaseId){
  const {ctx,sources}=await collect(executionId,'heuristics',testCaseId);demand(sources.length===1,'No existe evidencia de recuperación utilizable');const s=sources[0],r=s.operation,m=s.manifest;
  demand(r.type==='ERROR_RECOVERY_EXECUTION'&&r.measurementMode==='AUTOMATED'&&r.metrics?.satisfaction===null,'Evidencia de recuperación inválida');
  const row=recoveryRow(r,m.summary[0].report);demand(hashObject(row)===hashObject(m.summary[0]),'Resumen de recuperación inconsistente');
  const p=prepareHeuristicReview(m);return {ctx,s,p,packetHash:hashObject(p)};
 }
 async function prepare({executionId,testCaseId}){const {ctx,s,p,packetHash}=await packet(executionId,testCaseId);return persist(ctx,'PLAN_HEURISTIC_REVIEW_PACKET',{status:p.status,testCaseId,sourceEvidence:s.ref,packetHash,packet:p});}
 async function validate({executionId,testCaseId,packetHash,review}){
  const x=await packet(executionId,testCaseId);demand(packetHash===x.packetHash,'El paquete no coincide con la evidencia vigente');
  demand(Array.isArray(review?.evaluations)&&review.evaluations.length<=20&&review.evaluations.every(e=>typeof e.rationale==='string'&&e.rationale.length<=1200&&(e.recommendation==null||typeof e.recommendation==='string'&&e.recommendation.length<=1200)&&Array.isArray(e.evidenceIds)&&e.evidenceIds.length<=8&&new Set(e.evidenceIds).size===e.evidenceIds.length),'Propuesta heurística inválida');
  const validation=validateHeuristicReview(x.p,review);const {review:stored,...result}=await persist(x.ctx,'PLAN_HEURISTIC_REVIEW_VALIDATION',{status:validation.status,testCaseId,sourceEvidence:x.s.ref,packetHash,validation,review});return result;
 }
 async function collectAccessibility(executionId){
  const x=await collect(executionId,'accessibility'),{execution:e,plan,dir}=x.ctx;
  // Only new declarative plans use this additional branch. Historical packets stay byte-compatible.
  if(!webPlan(plan)||!plan.testCases.some(c=>c.testData?.oracleContract?.oracleId==='WEB_UI_ASSERTIONS'))return x;
  const webFailures=[];let budget=32*1024*1024;
  for(const c of plan.testCases){
   const r=e.results.find(y=>y.testCaseId===c.id),tool=c.testData?.operation?.tool,oracle=c.testData?.oracleContract?.oracleId;
   if(r?.status!=='FAILED'||!['WEB_UI_ASSERTIONS','IMAGES_ALT_PRESENT'].includes(oracle))continue;
   const evs=e.evidences.filter(ev=>r.evidenceIds.includes(ev.id)&&ev.testCaseId===c.id&&ev.source==='TOOL'&&ev.type==='JSON_REPORT'&&ev.producer===tool);
   demand(evs.length===1,'Evidencia WEB ambigua');const ev=evs[0];
   demand(UUID.test(ev.id)&&ev.executionId===e.id&&ev.artifactPath===`evidences/${ev.id}.json`,'Ruta WEB inválida');await verifyEvidence(e.id,ev,storageRoot);await requireDirectory(join(dir,'evidences'));
   const p=join(dir,'evidences',`${ev.id}.json`);await requireRegularFile(p);const size=(await lstat(p)).size;demand(size<=16*1024*1024&&size<=budget,'Límite de evidencia WEB');const bytes=await readFile(p);demand(bytes.length<=16*1024*1024&&bytes.length<=budget&&sha(bytes)===ev.sha256,'Evidencia WEB alterada');budget-=bytes.length;
   const data=JSON.parse(bytes.toString('utf8')),report=oracle==='WEB_UI_ASSERTIONS'?data.report:data.manifestOrReport;
   demand(data.type===(oracle==='WEB_UI_ASSERTIONS'?'PLAN_WEB_TASK_EVIDENCE':'PLAN_AUTOMATED_EVIDENCE')&&data.tool===tool&&report?.source==='MCP_TOOL'&&UUID.test(report.invocationId)&&report.invocationId===ev.metadata?.invocationId&&report.version===e.productVersion&&report.device===c.testData.device&&report.targetUrl===resolvePlanTarget(plan)&&report.headed===false,'Identidad WEB inconsistente');
   const b=bindAutomated(plan,c,{webTask:()=>{},analyze_page:()=>{}});
   if(oracle==='WEB_UI_ASSERTIONS')demand(report.type==='WEB_TASK_EXECUTION'&&report.tool===tool&&hashObject(report.webTask)===hashObject(b.args.webTask),'Contrato WEB alterado');
   else demand(report.type==='PAGE_ANALYSIS'&&report.scenarioId==='INITIAL'&&data.operationReport===null,'Inventario WEB inconsistente');
   const verdict=automatedVerdict(c,b,{report});demand(verdict.status==='FAILED','Fallo WEB no reproducible desde evidencia');
   let target,observation;
   if(oracle==='WEB_UI_ASSERTIONS'){const o=report.observations.at(-1),step=b.args.webTask.sequence[o.index];demand(step.kind==='check','Fallo sin comprobación');target=[step.selector];observation={stepIndex:o.index,expected:step,actual:o.actual};}
   else{target=['img'];observation={imagesWithoutAlt:report.summary.metrics.imagesWithoutAlt};}
   webFailures.push({ref:{testCaseId:c.id,caseStatus:r.status,evidenceId:ev.id,sha256:ev.sha256,tool,sourceInvocationId:report.invocationId},type:c.type,criterionIds:c.criterionIds,oracleId:oracle,target,device:c.testData.device,observation,reason:verdict.reason});
  }
  return {...x,webFailures};
 }
 return {analyze,prepare,validate,collectAccessibility};
}
