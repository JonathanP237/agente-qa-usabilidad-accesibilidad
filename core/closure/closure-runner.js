import {join} from 'node:path';
import {lstat,readdir,readFile,mkdir,rmdir,link,unlink,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {hashFile,hashObject,canonicalJson} from '../utils/hash.js';
import {evaluateExit} from './exit-evaluation.js';
const demand=(v,m)=>{if(!v)throw new Error(m);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH=/^[a-f0-9]{64}$/;
// Conjunto base histórico (flujo con triage manual v2) y conjunto del flujo automático.
const BASE_TRIAGE=['plan.json','approval.json','execution.json','defect-triage-proposal.json','defect-triage-review.json'];
const BASE_AUTO=['plan.json','approval.json','execution.json','auto-defects.json'];
const LOCKS=['.defect-triage-lock','.orchestration-lock'];
async function exists(p){try{await lstat(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
async function inventory(dir,expected){const s=await lstat(dir);demand(s.isDirectory()&&!s.isSymbolicLink(),'Directorio no regular');const actual=(await readdir(dir)).sort();demand(JSON.stringify(actual)===JSON.stringify([...expected].sort()),'Inventario de cierre contiene archivos faltantes, adicionales o bloqueos');}
async function readManifest(path){const s=await lstat(path);demand(s.isFile()&&!s.isSymbolicLink()&&s.size<=2*1024*1024,'Manifiesto inválido');const b=await readFile(path);demand(b.length<=2*1024*1024,'Manifiesto demasiado grande');return JSON.parse(b.toString('utf8'));}
// Publicación exclusiva: el archivo temporal completo se enlaza sin sobrescribir un sello existente.
async function publish(path,value){const temp=`${path}.${randomUUID()}.tmp`;await writeFile(temp,canonicalJson(value)+'\n',{flag:'wx'});try{await link(temp,path);}finally{await unlink(temp);}}
export function createClosureRunner({loadExecution,requireExecutionDirectory,triage,autoConsolidation=null,publishManifest=publish}){
 async function context(executionId){
  demand(typeof executionId==='string'&&UUID.test(executionId),'Corrida inválida');
  const dir=await requireExecutionDirectory(executionId);const run=await loadExecution(executionId);
  // Flujo nuevo: consolidación automática de defectos (sin triage manual). Si está
  // disponible y no hay registro de triage v1, el cierre usa los defectos auto-clasificados.
  let autoDefects=null;
  // El flujo histórico queda señalado por CUALQUIER artefacto de triage v1 (propuesta,
  // revisión o registro histórico). Solo en su ausencia total se usa el flujo automático.
  const hasLegacyTriage=await exists(join(dir,'defect-triage-proposal.json'))||await exists(join(dir,'defect-triage-review.json'))||await exists(join(dir,'defects.json'));
  if(autoConsolidation&&!hasLegacyTriage){try{autoDefects=await autoConsolidation.get({executionId});}catch{autoDefects=null;}}
  const t=await triage.get({executionId});demand(run.execution.id===executionId,'Identidad inválida');
  const evaluation=evaluateExit(run,t,autoDefects);
  if(await exists(join(dir,'.case-in-flight'))){evaluation.closureBlockers.push('CASE_IN_FLIGHT');evaluation.closureEligible=false;if(evaluation.releaseRecommendation!=='NOT_RECOMMENDED')evaluation.releaseRecommendation='NOT_EVALUABLE';}
  return {dir,run,evaluation};
 }
 async function evaluate({executionId}){const c=await context(executionId);return {...c.evaluation,evaluationHash:hashObject(c.evaluation),sealed:await exists(join(c.dir,'integrity.json'))};}
 async function files(c,{sealed=false,locked=false}={}){
  const e=c.run.execution;
  const artifacts=e.evidences.map(ev=>{demand(UUID.test(ev.id)&&typeof ev.artifactPath==='string'&&new RegExp(`^evidences/${ev.id}\\.(json|png|html|txt|webm)$`).test(ev.artifactPath),'Ruta de evidencia inválida');return ev.artifactPath;});
  const records=e.evidences.map(ev=>`evidence-records/${ev.id}.json`);
  // Selecciona el conjunto base según el flujo: automático (auto-defects.json) o histórico (triage v2).
  const BASE=await exists(join(c.dir,'auto-defects.json'))&&!await exists(join(c.dir,'defect-triage-review.json'))?BASE_AUTO:BASE_TRIAGE;
  await inventory(c.dir,[...BASE,'evidences','evidence-records',...(sealed?['integrity.json']:[]),...(locked?LOCKS:[])]);
  await inventory(join(c.dir,'evidences'),artifacts.map(p=>p.split('/')[1]));await inventory(join(c.dir,'evidence-records'),records.map(p=>p.split('/')[1]));
  const result=[];
  for(const path of [...BASE,...artifacts,...records].sort()){const full=join(c.dir,path),s=await lstat(full);demand(s.isFile()&&!s.isSymbolicLink(),'Archivo de cierre no regular');result.push({path,sha256:await hashFile(full)});}
  return result;
 }
 function validateDecision(decision,evaluation){
  demand(decision&&typeof decision.reviewer==='string'&&decision.reviewer.trim()===decision.reviewer&&decision.reviewer.length>0&&decision.reviewer.length<=200&&typeof decision.reason==='string'&&decision.reason.trim()===decision.reason&&decision.reason.length>0&&decision.reason.length<=1200&&typeof decision.closedAt==='string'&&Number.isFinite(Date.parse(decision.closedAt)),'Datos de cierre humano inválidos');
  demand(decision.acknowledgement===(evaluation.criteriaStatus==='MET'?'CLOSE_RECORD':'CLOSE_RECORD_WITH_UNMET_CRITERIA'),'Confirmación de cierre incompatible');
  demand(Object.keys(decision).sort().join(',')==='acknowledgement,closedAt,reason,reviewer','Campos de cierre inválidos');
 }
 async function seal({executionId,evaluationHash,reviewer,reason,acknowledgement}){
  demand(typeof executionId==='string'&&UUID.test(executionId),'Corrida inválida');
  const dir=await requireExecutionDirectory(executionId),held=[];
  try{
   for(const name of LOCKS){const p=join(dir,name);await mkdir(p);held.push(p);}
   demand(!await exists(join(dir,'integrity.json')),'Corrida ya sellada');
   const c=await context(executionId);demand(c.evaluation.closureEligible,'Cierre bloqueado por condiciones pendientes');demand(HASH.test(evaluationHash)&&evaluationHash===hashObject(c.evaluation),'Evaluación cambió; revisar nuevamente');
   const decision={reviewer,reason,acknowledgement,closedAt:new Date().toISOString()};validateDecision(decision,c.evaluation);
   const entries=await files(c,{locked:true});
   const current=await context(executionId);demand(hashObject(current.evaluation)===evaluationHash&&hashObject(await files(current,{locked:true}))===hashObject(entries),'Archivos cambiaron durante el cierre');
   const body={type:'EXECUTION_CLOSURE_MANIFEST',formatVersion:2,executionId,evaluationHash,evaluation:c.evaluation,decision,files:entries};const manifest={...body,manifestHash:hashObject(body)};
   await publishManifest(join(dir,'integrity.json'),manifest);
   return {type:'EXECUTION_CLOSURE',status:'SEALED',executionId,manifestHash:manifest.manifestHash,evaluationHash,criteriaStatus:c.evaluation.criteriaStatus,releaseRecommendation:c.evaluation.releaseRecommendation,filesSealed:entries.length};
  }finally{for(const p of held.reverse())await rmdir(p);}
 }
 // Cierre documental AUTOMÁTICO (flujo nuevo, sin comando humano). Sella el registro
 // si es elegible, con una decisión de sistema coherente con los criterios de salida.
 // No es aprobación de calidad ni de liberación: la recomendación sigue siendo la calculada.
 // Si no es elegible o ya está sellado, no lanza: devuelve el estado para que el reporte
 // pueda continuar con un informe no sellado.
 async function autoSeal({executionId}){
  demand(typeof executionId==='string'&&UUID.test(executionId),'Corrida inválida');
  const dir=await requireExecutionDirectory(executionId);
  if(await exists(join(dir,'integrity.json')))return {type:'EXECUTION_CLOSURE',status:'ALREADY_SEALED',executionId};
  const c=await context(executionId);
  if(!c.evaluation.closureEligible)return {type:'EXECUTION_CLOSURE',status:'NOT_ELIGIBLE',executionId,closureBlockers:c.evaluation.closureBlockers,criteriaStatus:c.evaluation.criteriaStatus,releaseRecommendation:c.evaluation.releaseRecommendation};
  const acknowledgement=c.evaluation.criteriaStatus==='MET'?'CLOSE_RECORD':'CLOSE_RECORD_WITH_UNMET_CRITERIA';
  const reason=c.evaluation.criteriaStatus==='MET'?'Cierre documental automático: criterios de salida cumplidos. No constituye aprobación de liberación.':'Cierre documental automático con criterios de salida no cumplidos; se conserva la recomendación calculada. No constituye aprobación de liberación.';
  return seal({executionId,evaluationHash:hashObject(c.evaluation),reviewer:'UXA-QA Agent (cierre automático)',reason,acknowledgement});
 }
 async function verify({executionId}){
  const c=await context(executionId),stored=await readManifest(join(c.dir,'integrity.json'));
  const {manifestHash,...body}=stored;
  demand(body.type==='EXECUTION_CLOSURE_MANIFEST'&&body.formatVersion===2&&body.executionId===executionId&&HASH.test(manifestHash)&&hashObject(body)===manifestHash,'Manifiesto alterado o incompatible');
  demand(Object.keys(body).sort().join(',')==='decision,evaluation,evaluationHash,executionId,files,formatVersion,type','Campos de manifiesto inválidos');
  demand(c.evaluation.closureEligible&&body.evaluationHash===hashObject(c.evaluation)&&hashObject(body.evaluation)===body.evaluationHash,'Evaluación sellada inconsistente');validateDecision(body.decision,c.evaluation);
  demand(hashObject(body.files)===hashObject(await files(c,{sealed:true})),'El manifiesto no coincide con los archivos actuales');
  return {type:'EXECUTION_CLOSURE_INTEGRITY',status:'VERIFIED',valid:true,executionId,manifestHash,filesVerified:body.files.length,evaluation:body.evaluation,decision:body.decision,limitations:['SHA-256 comprueba consistencia local, no es firma digital ni almacenamiento inmutable frente a quien controle todos los archivos.']};
 }
 return {evaluate,seal,autoSeal,verify};
}
