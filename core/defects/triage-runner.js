import { join } from 'node:path';
import { lstat,readFile,mkdir,rmdir } from 'node:fs/promises';
import { hashObject } from '../utils/hash.js';
import { writeJsonAtomic } from '../storage/json-storage.js';
import { buildTriagePacket,validateProposal,buildReview } from './triage.js';
const demand=(v,m)=>{if(!v)throw new Error(m);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROPOSAL='defect-triage-proposal.json', REVIEW='defect-triage-review.json';
async function exists(p){try{await lstat(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
async function read(p){const s=await lstat(p);demand(s.isFile()&&!s.isSymbolicLink()&&s.size<=4*1024*1024,'Archivo de triage inválido');const b=await readFile(p);demand(b.length<=4*1024*1024,'Archivo de triage demasiado grande');return JSON.parse(b.toString('utf8'));}
export function createTriageRunner({collectAccessibility,write=writeJsonAtomic}){
 async function context(executionId){
  demand(typeof executionId==='string'&&UUID.test(executionId),'Corrida inválida');
  const x=await collectAccessibility(executionId),packet=buildTriagePacket(x),dir=x.ctx.dir;
  demand(packet.executionId===executionId,'Corrida inconsistente');
  return {packet,packetHash:hashObject(packet),dir};
 }
 async function locked(c,fn){
  const lock=join(c.dir,'.defect-triage-lock');
  await mkdir(lock);
  try{
   demand(!await exists(join(c.dir,'integrity.json')),'Corrida sellada');
   demand(!await exists(join(c.dir,'.orchestration-lock')),'Corrida ocupada');
   demand(!await exists(join(c.dir,'defects.json')),'Existe registro histórico; no mezclar con triage v1');
   return await fn();
  }finally{await rmdir(lock);}
 }
 function original(proposal){return {proposals:proposal.proposals.map(({groupIds,title,description,severity,priority,impact,recommendation,groupingRationale,stepsToReproduce,expectedResult,actualResult})=>({groupIds,title,description,severity,priority,impact,recommendation,groupingRationale,stepsToReproduce,expectedResult,actualResult})),deferred:proposal.deferred};}
 async function getStored(c){
  if(!await exists(join(c.dir,PROPOSAL))){demand(!await exists(join(c.dir,REVIEW)),'Revisión sin propuesta');return null;}
  demand(!await exists(join(c.dir,'defects.json')),'Registros histórico y triage mezclados');
  const stored=await read(join(c.dir,PROPOSAL));
  demand(stored.type==='DEFECT_TRIAGE_PROPOSAL'&&stored.status==='PENDING_HUMAN_REVIEW'&&stored.executionId===c.packet.executionId&&stored.packetHash===c.packetHash&&stored.proposalHash===hashObject(stored.proposal),'Propuesta alterada o desactualizada');
  demand(hashObject(validateProposal(c.packet,original(stored.proposal)))===stored.proposalHash,'Propuesta persistida inválida');
  let review=null;
  if(await exists(join(c.dir,REVIEW))){
   review=await read(join(c.dir,REVIEW));
   const {reviewHash,...body}=review;
   demand(reviewHash===hashObject(body)&&hashObject(buildReview(c.packet,stored.proposal,review.decisions,review.reviewer,review.reviewedAt))===reviewHash,'Revisión alterada o inconsistente');
  }
  return {stored,review};
 }
 async function prepare({executionId}){const c=await context(executionId);return {...c.packet,status:'PREPARED',packetHash:c.packetHash};}
 async function validate({executionId,packetHash,proposals,deferred}){
  const c=await context(executionId);demand(packetHash===c.packetHash,'Paquete desactualizado');
  return locked(c,async()=>{
   const current=await getStored(c);demand(!current?.review,'Triage ya revisado; no modificar');
   const proposal=validateProposal(c.packet,{proposals:proposals===undefined?[]:proposals,deferred:deferred===undefined?[]:deferred});
   const out={type:'DEFECT_TRIAGE_PROPOSAL',status:'PENDING_HUMAN_REVIEW',executionId,packetHash,proposalHash:hashObject(proposal),proposal};
   await write(join(c.dir,PROPOSAL),out);return out;
  });
 }
 async function get({executionId}){
  const c=await context(executionId),x=await getStored(c);
  if(!x){const legacy=await exists(join(c.dir,'defects.json'));return {type:'DEFECT_TRIAGE_STATUS',executionId,status:legacy?'LEGACY_RECORD_PRESENT':'NOT_PREPARED',packetHash:c.packetHash,confirmedDefects:null};}
  return {type:'DEFECT_TRIAGE_STATUS',executionId,status:x.review?.status??'PENDING_HUMAN_REVIEW',packetHash:c.packetHash,proposalHash:x.stored.proposalHash,proposal:x.stored.proposal,review:x.review};
 }
 async function defects({executionId}){const x=await get({executionId});return {type:'EXECUTION_DEFECTS',executionId,status:x.status,defects:x.review?.defects??null,pendingCaseIds:x.review?.pendingCaseIds??null,failedCasesWithoutConfirmedDefect:x.review?.failedCasesWithoutConfirmedDefect??null,limitations:['Registro de triage v1; consulta evaluate_execution_exit y verify_execution_closure para cierre documental. No es una declaración de conformidad.']};}
 // Solo CLI humana; jamás se registra como herramienta MCP.
 async function approve({executionId,proposalHash,packetHash,decisions,reviewer}){
  const c=await context(executionId);demand(packetHash===c.packetHash,'Paquete desactualizado');
  return locked(c,async()=>{
   const x=await getStored(c);demand(x&&!x.review&&x.stored.proposalHash===proposalHash,'Propuesta ausente, alterada o ya revisada');
   const body=buildReview(c.packet,x.stored.proposal,decisions,reviewer,new Date().toISOString());
   const review={...body,reviewHash:hashObject(body)};
   await write(join(c.dir,REVIEW),review);return review;
  });
 }
 return {prepare,validate,get,defects,approve};
}
