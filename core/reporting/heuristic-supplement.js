import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { lstat, readFile } from 'node:fs/promises';
import { hashObject } from '../utils/hash.js';
import { prepareHeuristicReview, validateHeuristicReview } from '../usability/heuristic-review.js';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const demand=(v,m)=>{if(!v)throw new Error(m);};
const sha=b=>createHash('sha256').update(b).digest('hex');
export async function loadHeuristicSupplement({storageRoot,packetInvocationId,reviewInvocationId,report,execution,artifacts,entries}){
 demand([packetInvocationId,reviewInvocationId].every(x=>typeof x==='string'&&UUID.test(x))&&packetInvocationId!==reviewInvocationId,'Identificadores heurísticos inválidos');
 const root=join(storageRoot,'mcp-execution-analysis');
 async function regularDir(p){const s=await lstat(p);demand(s.isDirectory()&&!s.isSymbolicLink(),'Directorio heurístico no regular');}
 await regularDir(storageRoot);await regularDir(root);
 async function load(id){const dir=join(root,id);await regularDir(dir);const p=join(dir,'analysis.json'),s=await lstat(p);demand(s.isFile()&&!s.isSymbolicLink()&&s.size<=2*1024*1024,'Archivo heurístico no regular o demasiado grande');const b=await readFile(p);demand(b.length<=2*1024*1024,'Archivo heurístico demasiado grande');return {data:JSON.parse(b.toString('utf8')),sha256:sha(b),bytes:b.length};}
 const p=await load(packetInvocationId),v=await load(reviewInvocationId),a=p.data,b=v.data;
 for(const [x,id,type,status] of [[a,packetInvocationId,'PLAN_HEURISTIC_REVIEW_PACKET','PREPARED'],[b,reviewInvocationId,'PLAN_HEURISTIC_REVIEW_VALIDATION','VALIDATED_STRUCTURE']]){
 demand(x.type===type&&x.status===status&&x.invocationId===id&&x.executionId===report.executionId&&x.planId===report.planId&&x.planHash===report.planHash&&x.productVersion===report.productVersion&&x.source==='PLAN_EVIDENCE','Identidad heurística inconsistente');}
 const ref=a.sourceEvidence;demand(ref&&hashObject(ref)===hashObject(b.sourceEvidence)&&a.testCaseId===b.testCaseId&&a.testCaseId===ref.testCaseId&&ref.tool==='analyze_error_recovery','Referencias heurísticas inconsistentes');
 const c=report.cases.find(x=>x.id===ref.testCaseId),ev=execution.evidences.find(x=>x.id===ref.evidenceId);
 demand(c&&c.tool===ref.tool&&c.status===ref.caseStatus&&c.evidenceIds.includes(ref.evidenceId)&&ev&&ev.testCaseId===c.id&&ev.sha256===ref.sha256&&entries.get(`evidences/${ev.id}.json`)===ref.sha256,'Evidencia heurística no vinculada al sello');
 const data=artifacts.get(ev.id),m=data?.manifestOrReport,o=data?.operationReport;
 demand(data?.type==='PLAN_AUTOMATED_EVIDENCE'&&data.tool===ref.tool&&m?.source==='MCP_TOOL'&&m.invocationId===ref.sourceInvocationId&&o?.invocationId===m.invocationId&&o.version===report.productVersion&&o.device===c.device,'Origen heurístico inconsistente');
 const packet=prepareHeuristicReview(m);demand(packet.status==='PREPARED'&&packet.evaluations.length===10&&packet.evidence.length===1&&hashObject(packet)===a.packetHash&&a.packetHash===b.packetHash&&hashObject(a.packet)===a.packetHash,'Paquete heurístico no coincide con evidencia sellada');
 const review=b.review;demand(Array.isArray(review?.evaluations)&&review.evaluations.every(e=>Array.isArray(e.evidenceIds)&&e.evidenceIds.length<=8&&new Set(e.evidenceIds).size===e.evidenceIds.length&&typeof e.rationale==='string'&&e.rationale.length<=1200&&(e.recommendation==null||typeof e.recommendation==='string'&&e.recommendation.length<=1200)),'Propuesta heurística inválida');
 const validation=validateHeuristicReview(packet,review);demand(hashObject(validation)===hashObject(b.validation),'Validación heurística inconsistente');
 const evaluations=packet.evaluations.map(e=>{const r=review.evaluations.find(x=>x.id===e.id);return {id:e.id,heuristicId:e.heuristicId,name:e.heuristicName,scope:e.scope,questions:e.questions,status:r.status,rationale:r.rationale,recommendation:r.recommendation??null,evidenceIds:r.evidenceIds};});
 return {status:'EXTERNAL_VALIDATED_STRUCTURE',includedInSeal:false,humanReviewRequired:true,semanticAccuracyVerified:false,packetInvocationId,reviewInvocationId,packetHash:a.packetHash,sourceEvidence:ref,sourceFiles:[{invocationId:packetInvocationId,sha256:p.sha256,bytes:p.bytes},{invocationId:reviewInvocationId,sha256:v.sha256,bytes:v.bytes}],validation,evaluations,evidence:packet.evidence,limitations:[...packet.limitations,...validation.limitations,'Paquete y propuesta externos al sello. Hashes calculados al leer: no prueban autenticidad histórica ni aprobación humana.']};
}
