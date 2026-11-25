import { hashObject } from '../utils/hash.js';
import { consolidateFindings } from '../analysis/finding-consolidator.js';

const demand=(v,m)=>{if(!v)throw new Error(m);};
const sorted=v=>[...new Set(v)].sort();
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const text=(v,max=1200)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const fields=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...keys].sort().join('|');
const tags=r=>sorted((r.tags??[]).filter(t=>typeof t==='string'&&/^wcag[1-9][1-9]\d{1,2}$/.test(t)));
const criterion=t=>`WCAG-${t[4]}.${t[5]}.${t.slice(6)}`;
const limits=['Solo se clasifican infracciones axe-core de casos FAILED de escaneo formal. Otros fallos y nodos no localizados permanecen pendientes.','Agrupación técnica por regla, selector, versión, URL y motor; no demuestra causa raíz común.','El criterio descubierto procede de etiquetas del motor, no de una modificación del plan.','La validación no verifica semántica, severidad ni pertinencia de recomendaciones.','No se verifican PNG físicos ni se repiten pruebas. No autoriza liberación ni sellado.'];

export function buildTriagePacket({ctx,sources,missing,webFailures}){
 const {execution:e,plan}=ctx;
 demand(e.status==='COMPLETED'||e.status==='INTERRUPTED','Corrida activa');
 const failed=e.results.filter(r=>r.status==='FAILED');
 const failedIds=new Set(failed.map(r=>r.testCaseId));
 const relevant=sources.filter(s=>failedIds.has(s.ref.testCaseId));
 const scanMap=new Map(),scans=[];
 for(const s of relevant){
  const scan=s.operation??s.manifest;
  demand(!scanMap.has(scan.invocationId)&&s.ref.sourceInvocationId===scan.invocationId,'Invocación duplicada o inconsistente');
  scanMap.set(scan.invocationId,{scan,ref:s.ref});
  if(scan.status==='SCANNED'){
   const raw=scan.rawResults?.violations,c=scan.summary?.categories?.violations;
   demand(scan.scanAttempted===true&&Array.isArray(raw)&&raw.every(r=>Array.isArray(r.nodes))&&c?.ruleCount===raw.length&&c.nodeOccurrences===raw.reduce((n,r)=>n+r.nodes.length,0),'Métricas de infracciones inconsistentes');
  }
  scans.push({...scan,sourceReport:`evidences/${s.ref.evidenceId}.json`});
 }
 const consolidated=consolidateFindings(scans);
 const groups=consolidated.findings.filter(g=>g.category==='violations').map(g=>{
  demand(JSON.stringify(g.target).length<=2000&&g.observations.length<=100,'Grupo excede el alcance de triage');
  const observations=g.observations.map(o=>{
   const s=scanMap.get(o.invocationId),r=s.scan.rawResults.violations[o.ruleIndex],n=r.nodes[o.nodeIndex];
   demand(r.id===g.ruleId&&hashObject(n.target)===hashObject(g.target),'Referencia de nodo inconsistente');
   return {testCaseId:s.ref.testCaseId,evidenceId:s.ref.evidenceId,sha256:s.ref.sha256,sourceInvocationId:o.invocationId,scenarioId:o.scenarioId,device:o.device,ruleIndex:o.ruleIndex,nodeIndex:o.nodeIndex,impact:o.impact,wcagCriterionTags:tags(r),html:typeof n.html==='string'?n.html.slice(0,1200):null,failureSummary:typeof n.failureSummary==='string'?n.failureSummary.slice(0,1200):null};
  });
  const wcagCriterionTags=observations[0].wcagCriterionTags;
  demand(observations.every(o=>hashObject(o.wcagCriterionTags)===hashObject(wcagCriterionTags)),'Etiquetas WCAG inconsistentes en grupo');
  const caseIds=sorted(observations.map(o=>o.testCaseId));
  const plannedCriteria=caseIds.map(testCaseId=>({testCaseId,criterionIds:plan.testCases.find(c=>c.id===testCaseId).criterionIds}));
  return {id:g.id,ruleId:g.ruleId,version:g.version,pageUrl:g.url,engineVersion:g.engineVersion,target:g.target,occurrenceCount:g.occurrenceCount,scenarios:sorted(g.scenarios),devices:sorted(g.devices),observedImpacts:sorted(g.observedImpacts),wcagCriterionTags,criterionIds:wcagCriterionTags.map(criterion),plannedCriteria,observations};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 if(webFailures){
  for(const w of webFailures){
   const {ref}=w;demand(failedIds.has(ref.testCaseId)&&w.criterionIds.length>0,'Fallo WEB fuera de alcance');
   groups.push({id:hashObject(['WEB_CONTRACT',e.id,ref.testCaseId,w.oracleId]),ruleId:`WEB-CONTRACT-${ref.testCaseId}`,version:e.productVersion,pageUrl:plan.scope.baseUrl,engineVersion:'WEB_CONTRACT_V1',target:w.target,occurrenceCount:1,scenarios:['PLANNED_WEB'],devices:[w.device],observedImpacts:[],wcagCriterionTags:[],criterionIds:w.criterionIds,criterionProvenance:'PLAN_CONTRACT',defectType:w.type,plannedCriteria:[{testCaseId:ref.testCaseId,criterionIds:w.criterionIds}],observations:[{testCaseId:ref.testCaseId,evidenceId:ref.evidenceId,sha256:ref.sha256,sourceInvocationId:ref.sourceInvocationId,scenarioId:'PLANNED_WEB',device:w.device,impact:null,wcagCriterionTags:[],html:null,failureSummary:w.reason,contractObservation:w.observation}]});
  }
  groups.sort((a,b)=>a.id.localeCompare(b.id));
 }
 demand(groups.length<=80,'Demasiados grupos para esta fase');
 const unresolvedCases=failed.filter(r=>!groups.some(g=>g.observations.some(o=>o.testCaseId===r.testCaseId))||consolidated.unlocatedFindings.some(o=>o.category==='violations'&&scanMap.get(o.invocationId)?.ref.testCaseId===r.testCaseId)).map(r=>({testCaseId:r.testCaseId,reason:'Fallo sin cobertura completa de grupos localizados; requiere triage adicional'}));
 const packet={type:'DEFECT_TRIAGE_PACKET',formatVersion:1,executionId:e.id,planId:e.planId,planHash:e.planHash,productVersion:e.productVersion,executionStatus:e.status,executionHash:hashObject(e),failedCases:failed.map(r=>r.testCaseId),otherNonPassedCases:e.results.filter(r=>!['FAILED','PASSED','NOT_APPLICABLE'].includes(r.status)).map(r=>({testCaseId:r.testCaseId,status:r.status})),sources:[...relevant.map(s=>s.ref),...(webFailures??[]).map(w=>w.ref)],missing:missing.filter(s=>failedIds.has(s.testCaseId)),groups,unresolvedCases,unlocatedRecords:consolidated.unlocatedFindings.filter(o=>o.category==='violations').length,limitations:webFailures?[...limits.slice(1),'También se clasifican fallos de contratos WEB comprobados en evidencias originales. PLAN_CONTRACT es referencia planificada, no criterio descubierto por axe. Los grupos por caso pueden compartir causa; no asumir defectos únicos por conteo.']:limits};
 demand(Buffer.byteLength(JSON.stringify(packet))<=2*1024*1024,'Paquete demasiado grande');
 return packet;
}

export function validateProposal(packet,input){
 demand(fields(input,['proposals','deferred']),'Estructura de propuesta inválida');
 const {proposals,deferred}=input;
 demand(Array.isArray(proposals)&&Array.isArray(deferred)&&proposals.length+deferred.length<=80,'Cantidad de propuestas inválida');
 const seen=new Set(),groups=new Map(packet.groups.map(g=>[g.id,g]));
 const take=id=>{demand(hash(id)&&groups.has(id)&&!seen.has(id),'Grupo inexistente o duplicado');seen.add(id);return groups.get(id);};
 const normalized=proposals.map((p,i)=>{
  demand(fields(p,['groupIds','title','description','severity','priority','impact','recommendation','groupingRationale','stepsToReproduce','expectedResult','actualResult']),'Campos de propuesta inválidos');
  demand(Array.isArray(p.groupIds)&&p.groupIds.length>0&&p.groupIds.length<=80,'Propuesta sin grupos');
  for(const k of ['title','description','impact','recommendation','groupingRationale','expectedResult','actualResult'])demand(text(p[k],k==='title'?200:1200),`Texto inválido: ${k}`);
  demand(['CRITICAL','HIGH','MEDIUM','LOW'].includes(p.severity)&&['HIGH','MEDIUM','LOW'].includes(p.priority),'Clasificación inválida');
  demand(Array.isArray(p.stepsToReproduce)&&p.stepsToReproduce.length>=1&&p.stepsToReproduce.length<=10&&p.stepsToReproduce.every(s=>text(s,500)),'Pasos inválidos');
  const selected=p.groupIds.map(take).sort((a,b)=>a.id.localeCompare(b.id));
  demand(selected.every(g=>g.ruleId===selected[0].ruleId&&g.pageUrl===selected[0].pageUrl&&g.engineVersion===selected[0].engineVersion&&hashObject(g.criterionIds)===hashObject(selected[0].criterionIds)),'No agrupar reglas, destinos o criterios distintos');
  const obs=selected.flatMap(g=>g.observations);
  const testCaseIds=sorted(obs.map(o=>o.testCaseId));
  const criterionIds=selected[0].criterionIds;
  return {...p,groupIds:sorted(p.groupIds),proposalId:`PROP-${String(i+1).padStart(3,'0')}`,type:selected[0].defectType??'ACCESSIBILITY',pageUrl:selected[0].pageUrl,ruleId:selected[0].ruleId,criterionIds,criterionProvenance:selected[0].criterionProvenance??'AXE_RULE_TAGS',plannedCriteria:testCaseIds.map(testCaseId=>({testCaseId,criterionIds:selected.flatMap(g=>g.plannedCriteria).find(c=>c.testCaseId===testCaseId).criterionIds})),testCaseIds,evidenceIds:sorted(obs.map(o=>o.evidenceId)),targets:selected.map(g=>g.target),scenarios:sorted(selected.flatMap(g=>g.scenarios)),devices:sorted(selected.flatMap(g=>g.devices)),observedImpacts:sorted(selected.flatMap(g=>g.observedImpacts)),occurrenceCount:obs.length};
 });
 const postponed=deferred.map(d=>{demand(fields(d,['groupId','reason'])&&text(d.reason),'Aplazamiento inválido');take(d.groupId);return d;});
 demand(seen.size===groups.size,'Todos los grupos deben asignarse o aplazarse explícitamente');
 return {proposals:normalized,deferred:postponed};
}

export function buildReview(packet,proposal,decisions,reviewer,reviewedAt){
 demand(text(reviewer,200)&&typeof reviewedAt==='string'&&Number.isFinite(Date.parse(reviewedAt)),'Responsable o fecha inválidos');
 demand(Array.isArray(decisions)&&decisions.length===proposal.proposals.length,'Se requiere decisión por propuesta');
 const lookup=new Map(proposal.proposals.map(p=>[p.proposalId,p])),seen=new Set(),defects=[];
 for(const d of decisions){
  demand(fields(d,['proposalId','decision','reason'])&&lookup.has(d.proposalId)&&!seen.has(d.proposalId)&&['CONFIRMED','REJECTED','DEFERRED'].includes(d.decision)&&text(d.reason),'Decisión inválida o duplicada');seen.add(d.proposalId);
  if(d.decision==='CONFIRMED'){
   const p=lookup.get(d.proposalId);
   defects.push({...p,id:`DEF-${p.proposalId.slice(5)}`,executionId:packet.executionId,productVersion:packet.productVersion,status:'OPEN',confirmedBy:reviewer,confirmedAt:reviewedAt,confirmationReason:d.reason});
  }
 }
 const pending=sorted([...packet.unresolvedCases.map(c=>c.testCaseId),...packet.otherNonPassedCases.map(c=>c.testCaseId),...proposal.deferred.flatMap(d=>packet.groups.find(g=>g.id===d.groupId).observations.map(o=>o.testCaseId)),...decisions.filter(d=>d.decision==='DEFERRED').flatMap(d=>lookup.get(d.proposalId).testCaseIds)]);
 return {type:'DEFECT_TRIAGE_REVIEW',formatVersion:1,executionId:packet.executionId,planHash:packet.planHash,packetHash:hashObject(packet),proposalHash:hashObject(proposal),reviewer,reviewedAt,decisions,defects,pendingCaseIds:pending,failedCasesWithoutConfirmedDefect:packet.failedCases.filter(id=>!defects.some(d=>d.testCaseIds.includes(id))),status:pending.length?'REVIEWED_PARTIAL':'REVIEWED',semanticAccuracyVerified:false};
}
