import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { lstat, readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { hashObject, canonicalJson } from '../utils/hash.js';
import { loadHeuristicSupplement } from './heuristic-supplement.js';
import { renderAdvancedReports } from './report-views.js';
import { renderClientMarkdown, renderClientHtml, renderClientPdf } from './client-report.js';
import { extractDefectDetail, deriveCriterionAnalysis, summarizeExpected, summarizeObserved } from './client-analysis.js';
import { loadQualityAnalysis } from './quality-store.js';
const demand=(ok,msg)=>{if(!ok)throw new Error(msg);};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const HASH=/^[a-f0-9]{64}$/;
const sha=b=>createHash('sha256').update(b).digest('hex');
const limits=['Informe derivado de un sello documental verificado; no modifica el registro original ni autoriza liberación.','Las métricas son técnicas, no tiempos de usuarios humanos. Satisfacción no evaluada.','Las referencias WCAG no prueban cumplimiento individual ni integral. Ocurrencias no equivalen a defectos únicos.','Los PNG externos y las revisiones heurísticas derivadas no forman parte del sello v2.','No se compara con otras versiones sin corridas equivalentes verificadas.'];
const num=v=>Number.isFinite(v)&&v>=0?v:null;
const bool=v=>typeof v==='boolean'?v:null;
const str=v=>typeof v==='string'?v:null;
const arr=v=>Array.isArray(v)?v:[];
export function buildReport({manifest,plan,execution,review,autoDefects=null,artifacts}){
 const e=manifest.evaluation;
 demand(plan.id===e.planId&&execution.id===e.executionId&&execution.planHash===e.planHash&&hashObject(plan)===e.planHash&&hashObject(execution)===e.executionHash,'Identidad de informe inconsistente');
 // Fuente de defectos: flujo automático (auto-defects.json) o histórico (revisión de triage).
 const autoMode=autoDefects!==null;
 if(autoMode)demand(Array.isArray(autoDefects.defects)&&e.triage?.mode==='AUTOMATIC_CONSOLIDATION','Consolidación automática inconsistente');
 else demand(review.reviewHash===e.triage.reviewHash&&review.status==='REVIEWED'&&Array.isArray(review.defects),'Revisión de defectos inconsistente');
 const results=new Map(execution.results.map(r=>[r.testCaseId,r]));
 demand(results.size===plan.testCases.length&&results.size===execution.results.length,'Casos inconsistentes');
 const cases=plan.testCases.map(c=>{const r=results.get(c.id);demand(r,'Resultado faltante');return {id:c.id,title:c.title,requirements:c.requirementIds,plannedCriteria:c.criterionIds,device:c.testData?.device??null,priority:c.priority??null,mandatory:bool(c.mandatory),mode:c.executionMode,tool:c.testData?.operation?.tool??null,oracle:c.testData?.oracleContract?.oracleId??null,status:r.status,attempted:r.attempted,durationMs:num(r.durationMs),expected:c.expectedResult,observed:r.observedResult??null,reason:r.reason??null,evidenceIds:r.evidenceIds};});
 const accessibility=[],tasks=[],recovery=[],walkthrough=[],unavailable=[],webTasks=[];
 for(const c of cases){
  if(c.oracle==='WEB_UI_ASSERTIONS'){
   const found=c.evidenceIds.map(id=>({id,data:artifacts.get(id)})).filter(x=>x.data?.type==='PLAN_WEB_TASK_EVIDENCE'&&x.data.tool===c.tool);
   if(found.length!==1){unavailable.push({caseId:c.id,reason:'Evidencia WEB ausente o ambigua'});continue;}
   const {id,data}=found[0],o=data.report;webTasks.push({caseId:c.id,evidenceId:id,device:c.device,tool:c.tool,status:o.status,durationMs:num(o.durationMs),sequence:o.webTask.sequence,observations:o.observations});continue;
  }
  if(!['scan_accessibility','scan_accessibility_states','run_usability_tasks','analyze_error_recovery','open_walkthrough'].includes(c.tool))continue;
  const matches=c.evidenceIds.map(id=>({id,data:artifacts.get(id)})).filter(x=>x.data&&(c.tool==='open_walkthrough'?x.data.type==='AGENT_WALKTHROUGH':x.data.type==='PLAN_AUTOMATED_EVIDENCE'&&x.data.tool===c.tool));
  if(matches.length!==1){unavailable.push({caseId:c.id,reason:'Fuente técnica ausente o ambigua'});continue;}
  const {id,data}=matches[0],o=data.operationReport??data.manifestOrReport??data, m=o.metrics??{},ref={caseId:c.id,evidenceId:id,device:c.device};
  if(c.tool.startsWith('scan_accessibility')){const cat=o.summary?.categories;accessibility.push({...ref,status:str(o.status),scenario:str(o.scenarioId),violationRules:num(cat?.violations?.ruleCount),violationNodes:num(cat?.violations?.nodeOccurrences),passRules:num(cat?.passes?.ruleCount),incompleteRules:num(cat?.incomplete?.ruleCount),inapplicableRules:num(cat?.inapplicable?.ruleCount),rules:arr(o.violations).map(v=>({ruleId:str(v.ruleId),impact:str(v.impact),nodes:num(v.affectedNodeCount),criteria:arr(v.wcagCriterionTags)}))});}
  else if(c.tool==='run_usability_tasks')tasks.push({...ref,taskId:str(o.taskId),status:str(o.status),goalAchieved:bool(m.goalAchieved),plannedActions:num(m.plannedActions),attemptedActions:num(m.attemptedActions),completedActions:num(m.completedActions),durationMs:num(o.durationMs)});
  else if(c.tool==='analyze_error_recovery')recovery.push({...ref,scenario:str(o.scenarioId),status:str(o.status),rejectionVerified:bool(m.rejectionVerified),recoveryVerified:bool(m.recoveryVerified),recoveryActions:num(m.recoveryActions),recoveryDurationMs:num(m.recoveryDurationMs)});
  else walkthrough.push({...ref,goalId:str(o.goalId),verificationStatus:str(o.goalVerification?.status),goalVerified:bool(o.goalVerified),initialCount:num(o.goalVerification?.initial?.cartCount),finalCount:num(o.goalVerification?.final?.cartCount),expectedProductPresent:bool(o.goalVerification?.final?.expectedProductPresent),actionRequests:num(o.actionRequests)});
 }
 // Normaliza defectos de la fuente vigente a la forma que consume el informe.
 const rawDefects=autoMode?autoDefects.defects:review.defects;
 const defects=rawDefects.map(d=>{const observations=arr(d.observations);const detail=extractDefectDetail({ruleIds:arr(d.ruleIds),criterionIds:arr(d.criterionIds),target:d.target,observations});return {id:d.id,title:d.title,status:d.status,severity:d.severity,priority:d.priority,ruleId:d.ruleId??(arr(d.ruleIds)[0]??null),ruleIds:arr(d.ruleIds),criterionIds:arr(d.criterionIds),testCaseIds:arr(d.testCaseIds),requirementIds:arr(d.requirementIds),evidenceIds:arr(d.evidenceIds),occurrenceCount:d.occurrenceCount??observations.length,targets:d.targets??(d.target?[d.target]:[]),detectionMethods:arr(d.detectionMethods),recommendation:d.recommendation,description:d.description,impact:d.impact??null,expectedResult:d.expectedResult??null,actualResult:d.actualResult??null,clientExpected:d.expectedResult??detail.expected,clientObserved:d.actualResult??detail.observed,measurement:detail.measurement,elementLabel:detail.elementLabel,acceptanceCriterion:detail.acceptanceCriterion,stepsToReproduce:arr(d.stepsToReproduce),scenarios:arr(d.scenarios),devices:arr(d.devices),confirmedBy:d.confirmedBy??null,confirmedAt:d.confirmedAt??null,confirmationReason:d.confirmationReason??null,classification:d.classification??null,groupingRationale:d.groupingRationale??null,criterionProvenance:d.criterionProvenance??null,observedImpacts:arr(d.observedImpacts),plannedCriteria:arr(d.plannedCriteria)};});
 const traceability=plan.requirements.map(r=>{const linked=cases.filter(c=>c.requirements.includes(r.id));return {requirementId:r.id,title:r.title,cases:linked.map(c=>({id:c.id,status:c.status,evidenceIds:c.evidenceIds})),status:!linked.length?'NO_CASE':linked.every(c=>c.status==='PASSED')?'ALL_LINKED_CASES_PASSED':linked.some(c=>c.status==='FAILED')?'LINKED_CASE_FAILED':'NOT_ALL_PASSED'};});
 // Análisis determinista por requisito y por criterio para el informe CLIENT (Bloque 3).
 const reqVerdict=lc=>!lc.length?'NOT_EVALUATED':lc.some(c=>c.status==='FAILED')?'FAILED':lc.every(c=>c.status==='PASSED')?'PASSED':'PARTIAL';
 const requirementAnalysis=plan.requirements.map(req=>{const lc=cases.filter(c=>c.requirements.includes(req.id));const linkedDefects=defects.filter(d=>d.requirementIds.includes(req.id));return {requirementId:req.id,title:req.title,verdict:reqVerdict(lc),devicesCovered:[...new Set(lc.map(c=>c.device).filter(Boolean))],evidenceIds:[...new Set(lc.flatMap(c=>c.evidenceIds))],expected:summarizeExpected(lc),observed:summarizeObserved(lc,linkedDefects),defectIds:linkedDefects.map(d=>d.id),cases:lc.map(c=>({id:c.id,device:c.device,status:c.status,reason:c.reason??null,expected:c.expected??null}))};});
 const criterionAnalysis=deriveCriterionAnalysis({cases,defects});
 return {type:'SEALED_EXECUTION_REPORT',formatVersion:2,executionId:e.executionId,planId:e.planId,planHash:e.planHash,manifestHash:manifest.manifestHash,evaluationHash:manifest.evaluationHash,sourceFiles:manifest.files,productVersion:e.productVersion,objective:plan.objective,scope:plan.scope,decision:manifest.decision,evaluation:e,cases,traceability,requirementAnalysis,criterionAnalysis,accessibility,usability:{tasks,recovery,walkthrough,...(webTasks.length?{webTasks}:{}),satisfaction:{status:'NOT_EVALUATED',score:null}},defects,unavailable,heuristics:{status:'NOT_INCLUDED_IN_SEAL'},comparison:{status:'NOT_EVALUATED'},limitations:limits};
}
export function renderReports(r){return renderAdvancedReports(r);}
// Verifica antes y después de leer una instantánea; cada archivo leído se contrasta con el sello.
export function createReportingRunner({verify,requireExecutionDirectory,storageRoot,pdfRenderer=renderClientPdf}){
 async function snapshot(executionId, options={}){
  demand(typeof executionId==='string'&&UUID.test(executionId),'Identificador inválido');const v=await verify({executionId});demand(v.valid===true&&v.status==='VERIFIED'&&v.executionId===executionId,'Sello no verificado');const dir=await requireExecutionDirectory(executionId);
  async function read(path,max=16*1024*1024){const s=await lstat(path);demand(s.isFile()&&!s.isSymbolicLink()&&s.size<=max,'Archivo no regular o demasiado grande');const b=await readFile(path);demand(b.length<=max,'Archivo demasiado grande');return b;}
  const manifest=JSON.parse(await read(join(dir,'integrity.json'),2*1024*1024));const {manifestHash,...body}=manifest;demand(manifestHash===v.manifestHash&&hashObject(body)===manifestHash&&manifest.formatVersion===2,'Manifiesto inconsistente');
  const entries=new Map(manifest.files.map(f=>[f.path,f.sha256]));demand(entries.size===manifest.files.length,'Archivos duplicados');let budget=64*1024*1024;
  async function json(path){const h=entries.get(path);demand(HASH.test(h??''),'Archivo no sellado');const b=await read(join(dir,path));budget-=b.length;demand(budget>=0&&sha(b)===h,'Evidencia alterada o límite excedido');return JSON.parse(b.toString('utf8'));}
  const plan=await json('plan.json'),execution=await json('execution.json'),artifacts=new Map();
  // Flujo nuevo (automático): el sello incluye auto-defects.json. Flujo histórico: defect-triage-review.json.
  const sealedPaths=new Set(manifest.files.map(f=>f.path));
  const autoMode=sealedPaths.has('auto-defects.json');
  const review=autoMode?null:await json('defect-triage-review.json');
  const autoDefects=autoMode?await json('auto-defects.json'):null;
  const sd=await lstat(join(dir,'evidences'));demand(sd.isDirectory()&&!sd.isSymbolicLink(),'Directorio de evidencia inválido');
  for(const ev of execution.evidences){if(ev.type!=='JSON_REPORT'&&!ev.artifactPath?.endsWith('.json'))continue;demand(UUID.test(ev.id)&&ev.artifactPath===`evidences/${ev.id}.json`,'Ruta de evidencia inválida');artifacts.set(ev.id,await json(ev.artifactPath));}
  const report=buildReport({manifest,plan,execution,review,autoDefects,artifacts});
  const {packetInvocationId,reviewInvocationId,reportMode}=options;
  if(reportMode==='CLIENT'){
   report.planName=plan.name??null;report.productName=plan.productName??null;
   const images=[];let imageBudget=16*1024*1024;
   for(const ev of execution.evidences.filter(x=>x.type==='SCREENSHOT'&&x.artifactPath?.endsWith('.png'))){
    demand(UUID.test(ev.id)&&ev.artifactPath===`evidences/${ev.id}.png`,'Ruta de captura inválida');
    const h=entries.get(ev.artifactPath);demand(HASH.test(h??'')&&h===ev.sha256,'Captura no sellada');
    const bytes=await read(join(dir,ev.artifactPath),8*1024*1024);imageBudget-=bytes.length;
    demand(imageBudget>=0&&sha(bytes)===h&&bytes.length>=33&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR'&&bytes.readUInt32BE(16)>0&&bytes.readUInt32BE(20)>0&&bytes.readUInt32BE(16)*bytes.readUInt32BE(20)<=16000000,'Captura alterada, inválida o límite excedido');
    images.push({filename:`evidence-${ev.id}.png`,caption:`${ev.testCaseId} · ${ev.id} · ${ev.description??'Captura registrada'}`,bytes,sha256:h});
   }
   report.clientImages=images;
   // Análisis IA validado y persistido (derivado, fuera del sello). Solo si corresponde a esta corrida.
   const quality=await loadQualityAnalysis(storageRoot,executionId,report.evaluation.executionHash);
   if(quality)report.quality=quality;
  }
  if(packetInvocationId!==undefined||reviewInvocationId!==undefined){report.heuristics=await loadHeuristicSupplement({storageRoot,packetInvocationId,reviewInvocationId,report,execution,artifacts,entries});report.formatVersion=3;}
  const after=await verify({executionId});demand(after.valid===true&&after.status==='VERIFIED'&&after.manifestHash===manifestHash,'Sello cambió durante lectura');return report;
 }
 async function generate({executionId,packetInvocationId,reviewInvocationId,reportMode='TECHNICAL'}){
  demand(['TECHNICAL','CLIENT'].includes(reportMode),'Modo de informe inválido');
  const report=await snapshot(executionId,{packetInvocationId,reviewInvocationId,reportMode}),invocationId=randomUUID(),generatedAt=new Date().toISOString();
  const images=report.clientImages??[];delete report.clientImages;
  const payload={...report,invocationId,generatedAt,...(reportMode==='CLIENT'?{reportMode,images:images.map(({bytes,...ref})=>ref)}:{})},reportHash=hashObject(payload);
  let files;
  if(reportMode==='CLIENT'){
   const meta={generatedAt,invocationId,reportHash,images};
   const pdf=await pdfRenderer(renderClientHtml(report,meta));demand(pdf instanceof Uint8Array&&Buffer.from(pdf).subarray(0,5).toString()==='%PDF-','No se generó un PDF válido');
   files={'informe-cliente.md':renderClientMarkdown(report,meta),'informe-cliente.pdf':pdf,...Object.fromEntries(images.map(x=>[x.filename,x.bytes]))};
  }else{files=renderReports(report);files['report.json']=canonicalJson(payload)+'\n';}
  const root=join(storageRoot,'mcp-final-reports');await mkdir(root,{recursive:true});const s=await lstat(root);demand(s.isDirectory()&&!s.isSymbolicLink(),'Directorio de informes inválido');const dir=join(root,invocationId);await mkdir(dir);
  try{for(const [name,content] of Object.entries(files))await writeFile(join(dir,name),content,{flag:'wx'});
   if(reportMode==='CLIENT'){const after=await verify({executionId});demand(after.valid===true&&after.status==='VERIFIED'&&after.manifestHash===report.manifestHash,'Sello cambió durante generación');}
   return {type:'FINAL_REPORTS',status:'GENERATED',invocationId,executionId,manifestHash:report.manifestHash,reportHash,directory:dir,files:Object.keys(files),...(reportMode==='CLIENT'?{reportMode,fileHashes:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,sha(v)]))}:{}),summary:{metrics:report.evaluation.metrics,criteriaStatus:report.evaluation.criteriaStatus,releaseRecommendation:report.evaluation.releaseRecommendation,defects:report.defects.length,missingTechnicalSources:report.unavailable,heuristics:report.heuristics.includedInSeal===false?{status:report.heuristics.status,includedInSeal:false,validation:report.heuristics.validation,packetInvocationId,reviewInvocationId}:report.heuristics,comparison:report.comparison},limitations:report.limitations};
  }catch(e){await rm(dir,{recursive:true,force:true});throw e;}
 }
 return {generate,snapshot};
}
