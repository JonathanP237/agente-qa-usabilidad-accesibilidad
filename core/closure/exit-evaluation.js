import {hashObject} from '../utils/hash.js';
const demand=(v,m)=>{if(!v)throw new Error(m);};
const STATES=['DESIGNED','READY','PASSED','FAILED','BLOCKED','ERROR','INCONCLUSIVE','MANUAL_REQUIRED','NOT_APPLICABLE'];
const pct=(n,d)=>d?100*n/d:null;
const check=(id,required,observed,ok)=>({id,required,observed,status:ok===null?'UNKNOWN':ok?'MET':'NOT_MET'});
// Entradas verificadas por el servicio: instantáneas, evidencias y, según el flujo,
// revisión de triage (histórico) o consolidación automática de defectos (nuevo flujo).
// autoDefects (opcional): resultado de consolidateDefects para el flujo sin triage manual.
// Cuando se provee, el cierre NO depende del triage manual (REVIEWED_PARTIAL,
// TRIAGE_NOT_FULLY_REVIEWED, pendingCaseIds) y usa los defectos auto-clasificados.
export function evaluateExit({execution:e,plan:p,approval:a},triage,autoDefects=null){
 demand(e.status==='COMPLETED'||e.status==='INTERRUPTED','Se requiere una corrida finalizada');
 demand(e.id===triage.executionId&&e.planId===p.id&&e.planHash===hashObject(p)&&a.planHash===e.planHash&&a.planId===p.id&&a.decision==='APPROVED'&&Date.parse(a.approvedAt)<=Date.parse(e.startedAt),'Identidad o aprobación inconsistente');
 const planned=p.testCases.length, map=new Map(e.results.map(r=>[r.testCaseId,r]));
 demand(planned>0&&map.size===planned&&e.results.length===planned&&new Set(p.testCases.map(c=>c.id)).size===planned&&p.testCases.every(c=>map.has(c.id)&&map.get(c.id).executionMode===c.executionMode),'Resultados fuera del plan');
 const counts=Object.fromEntries(STATES.map(s=>[s,0]));
 for(const r of e.results){demand(STATES.includes(r.status)&&r.attempted===['PASSED','FAILED','ERROR','INCONCLUSIVE'].includes(r.status),'Estado de resultado inconsistente');counts[r.status]++;}
 const evidence=new Map(e.evidences.map(v=>[v.id,v]));
 demand(evidence.size===e.evidences.length,'Evidencia duplicada');
 const withEvidence=e.results.filter(r=>r.evidenceIds.length>0&&r.evidenceIds.every(id=>evidence.get(id)?.testCaseId===r.testCaseId&&evidence.get(id)?.executionId===e.id)).length;
 const attempted=e.results.filter(r=>r.attempted).length, passed=counts.PASSED;
 const mandatory=p.testCases.filter(c=>c.mandatory&&c.priority==='HIGH'),mandatoryFailed=mandatory.filter(c=>map.get(c.id).status!=='PASSED').map(c=>c.id);
 // Modo nuevo: consolidación automática de defectos. El cierre no depende del triage manual.
 const auto=autoDefects&&Array.isArray(autoDefects.defects);
 const reviewed=['REVIEWED','REVIEWED_PARTIAL'].includes(triage.status);
 const review=triage.review;
 demand(!reviewed||review?.status===triage.status&&review.executionId===e.id&&review.planHash===e.planHash&&review.packetHash===triage.packetHash&&review.proposalHash===triage.proposalHash&&Array.isArray(review.defects)&&Array.isArray(review.pendingCaseIds)&&Array.isArray(review.failedCasesWithoutConfirmedDefect),'Revisión inconsistente');
 // complete: en el flujo automático SIEMPRE está completo (no hay revisión pendiente que
 // bloquee). En el histórico conserva la regla de triage revisado.
 const complete=auto?true:(triage.status==='REVIEWED'&&review.pendingCaseIds.length===0);
 // críticos abiertos: del flujo automático (severidad CRITICAL) o del triage histórico.
 const critical=auto?autoDefects.defects.filter(d=>d.severity==='CRITICAL').length:(reviewed?review.defects.filter(d=>d.status==='OPEN'&&d.severity==='CRITICAL').length:null);
 const threshold=p.exitCriteria;
 const criteria=[check('EXECUTION_RATE',threshold.minimumExecutionRate,pct(attempted,planned),pct(attempted,planned)>=threshold.minimumExecutionRate),check('PASS_RATE',threshold.minimumPassRate,pct(passed,planned),pct(passed,planned)>=threshold.minimumPassRate),check('MANDATORY_HIGH',threshold.mandatoryHighPriorityMustPass,mandatoryFailed,!threshold.mandatoryHighPriorityMustPass||mandatoryFailed.length===0),check('NO_OPEN_CRITICAL_DEFECTS',threshold.noOpenCriticalDefects,critical,!threshold.noOpenCriticalDefects?true:critical>0?false:complete?true:null),check('REQUIRE_EVIDENCE',threshold.requireEvidence,withEvidence,!threshold.requireEvidence||withEvidence===planned)];
 const status=criteria.some(c=>c.status==='NOT_MET')?'NOT_MET':criteria.some(c=>c.status==='UNKNOWN')?'UNKNOWN':'MET';
 const blockers=[];
 if(e.status!=='COMPLETED')blockers.push('EXECUTION_NOT_COMPLETED');
 // El blocker de triage manual SOLO aplica al flujo histórico. En el flujo automático
 // la consolidación no requiere revisión humana y por tanto no bloquea el cierre.
 if(!auto&&!complete)blockers.push('TRIAGE_NOT_FULLY_REVIEWED');
 if(counts.DESIGNED+counts.READY>0)blockers.push('PENDING_CASES');
 // El cierre de un registro no requiere aprobar las pruebas. Sí requiere triage completo.
 return {type:'EXECUTION_EXIT_EVALUATION',formatVersion:1,executionId:e.id,planId:e.planId,planHash:e.planHash,executionHash:hashObject(e),productVersion:e.productVersion,executionStatus:e.status,criteriaStatus:status,criteria,metrics:{planned,attempted,passed,counts,executionRate:pct(attempted,planned),passRate:pct(passed,planned),casesWithVerifiedEvidence:withEvidence,evidenceCount:e.evidences.length,mandatoryHigh:mandatory.length,mandatoryHighNotPassed:mandatoryFailed},triage:auto?{mode:'AUTOMATIC_CONSOLIDATION',status:'AUTO_CONSOLIDATED',consolidationHash:autoDefects.consolidationHash??null,confirmedDefects:null,uniqueDefects:autoDefects.defects.length,openDefects:autoDefects.defects.length,openCriticalDefects:critical,severityDistribution:autoDefects.severityDistribution??null,pendingCaseIds:[],failedCasesWithoutConfirmedDefect:[]}:{status:triage.status,packetHash:triage.packetHash??null,proposalHash:triage.proposalHash??null,reviewHash:review?.reviewHash??null,confirmedDefects:reviewed?review.defects.length:null,openDefects:reviewed?review.defects.filter(d=>d.status==='OPEN').length:null,openCriticalDefects:critical,pendingCaseIds:review?.pendingCaseIds??null,failedCasesWithoutConfirmedDefect:review?.failedCasesWithoutConfirmedDefect??null},closureEligible:blockers.length===0,closureBlockers:blockers,releaseRecommendation:status==='NOT_MET'?'NOT_RECOMMENDED':status==='MET'&&blockers.length===0?'CRITERIA_MET_REQUIRES_EXTERNAL_DECISION':'NOT_EVALUABLE',limitations:['Las tasas usan todos los casos planificados como denominador; no se excluyen casos no aplicables, bloqueados o sin veredicto.','Evidencia verificada corresponde a archivos registrados y metadatos; no valida interpretaciones ni PNG externos referenciados.','Sin defectos críticos abiertos significa sin críticos registrados en el triage revisado, no ausencia universal.','Cierre documental no equivale a liberación, corrección de defectos, conformidad WCAG o aprobación humana de la calidad.',p.testCases.some(c=>c.testData?.oracleContract?.oracleId==='WEB_UI_ASSERTIONS')?'El triage cubre infracciones axe-core localizadas y fallos verificables de contratos WEB; los fallos técnicos no resueltos bloquean cierre.':'El triage v1 solo cubre infracciones axe-core localizadas de escaneos fallidos.']};
}
