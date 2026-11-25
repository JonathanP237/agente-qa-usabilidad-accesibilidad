import {WEB_TASK_TOOLS,validateWebTask} from '../execution/web-task.js';
import {WEB_TOOLS,resolveTarget} from '../config/web-target.js';
import { getOracleCatalog, buildOracleContract } from '../execution/oracle-catalog.js';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCatalog, CAPABILITIES, CATALOG_VERSION } from '../requirements/quality-catalog.js';
import { validateAnalysis } from '../requirements/requirements-analysis.js';

const ROOT=fileURLToPath(new URL('../../reports/',import.meta.url));
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TARGETS=Object.freeze({'1.0.0':'http://127.0.0.1:3000/v1/','1.0.1':'http://127.0.0.1:3000/v2/'});
const SINGLE=['scan_accessibility','analyze_page','analyze_keyboard','open_walkthrough'];
const IDS=Object.freeze({scan_accessibility_states:['INITIAL','SEARCH','EMPTY_SEARCH','CART','INVALID_FORM','SUCCESS'],run_usability_tasks:['USA-001','USA-002','USA-003'],analyze_error_recovery:['REC-001','REC-002']});
const DIRECT=[...SINGLE,...Object.keys(IDS)];
const LIMITATIONS=['Diseño estructural, no ejecución ni aprobación.','Una asociación con una herramienta no garantiza cobertura semántica del criterio o del requisito.','Cada plan corresponde a una versión; mobile es una resolución emulada.','Los métodos dependientes de una corrida (métricas y revisión heurística) requieren orquestación posterior.','Un plan no constituye certificación normativa ni medición de satisfacción humana.'];
const canonical=v=>Array.isArray(v)?v.map(canonical):v!==null&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const hash=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const demand=(v,m)=>{if(!v)throw new Error(m);};
const unique=(a,m)=>demand(new Set(a).size===a.length,`Duplicados: ${m}`);
const priority=(a,b)=>['HIGH','MEDIUM','LOW'][Math.min(['HIGH','MEDIUM','LOW'].indexOf(a),['HIGH','MEDIUM','LOW'].indexOf(b))];
async function check(path,dir){const s=await lstat(path);demand(!s.isSymbolicLink()&&(dir?s.isDirectory():s.isFile()),'Ruta no regular');return s;}
async function readBounded(path){const s=await check(path,false);demand(s.size<=2*1024*1024,'Informe demasiado grande');const b=await readFile(path);demand(b.length<=2*1024*1024,'Informe demasiado grande');return JSON.parse(b.toString('utf8'));}

// Parámetros de alcance construidos por código, nunca URLs o selectores de la IA.
export function bindOperation({tool,device,operationId},version){
 demand(Object.hasOwn(TARGETS,version)&&['desktop','mobile'].includes(device),'Versión o resolución inválida');
 demand(DIRECT.includes(tool),'Herramienta sin ejecución directa en esta fase');
 if(SINGLE.includes(tool)){
  demand(operationId===null,'La herramienta no admite operationId distinto de null; para open_walkthrough el servidor deriva goalId');
  return {tool,args:tool==='open_walkthrough'?{version,device,goal:'Agregar exactamente un teclado mecánico al carrito',goalId:'GOAL-CART-001',headed:false}:{version,device,headed:false}};
 }
 demand(IDS[tool].includes(operationId),'Operación desconocida o incompatible');
 const key={scan_accessibility_states:'scenarios',run_usability_tasks:'taskIds',analyze_error_recovery:'scenarioIds'}[tool];
 return {tool,args:{versions:[version],devices:[device],[key]:[operationId],collectEvidence:true,headed:false}};
}

export function designView(packet,analysis,version,analysisInvocationId){
 demand(['UXA_STORE','WEB'].includes(packet.system.target)&&packet.system.versions.includes(version),'Versión fuera del alcance');
 const direct=packet.system.target==='WEB'?WEB_TOOLS:DIRECT;
 const ready=analysis.evaluations.filter(e=>e.disposition==='READY_FOR_DESIGN');
 const eligible=ready.map(e=>({requirement:packet.requirements.find(r=>r.id===e.requirementId),risk:e.risk,proposedPriority:e.proposedPriority,acceptanceConditions:e.acceptanceConditions,links:e.links.map(l=>({...l,directTools:l.toolNames.filter(t=>direct.includes(t)),deferredTools:l.toolNames.filter(t=>!direct.includes(t))}))}));
 return {type:'TEST_DESIGN_CONTEXT',status:'PREPARED',packetInvocationId:packet.invocationId,analysisInvocationId,analysisHash:hash(analysis),version,devices:packet.system.devices,scope:packet.system.scope,eligible,excluded:analysis.evaluations.filter(e=>e.disposition!=='READY_FOR_DESIGN').map(e=>({requirementId:e.requirementId,disposition:e.disposition,questions:e.questions,rationale:e.rationale})),operationIds:packet.system.target==='WEB'?{}:IDS,individualTools:packet.system.target==='WEB'?WEB_TOOLS:SINGLE,oracleCatalog:getOracleCatalog(packet.system.target==='WEB'),directTools:direct,...(packet.system.target==='WEB'?{baseUrl:packet.system.baseUrl}:{}),limitations:LIMITATIONS};
}

// El modelo propone los casos; el código conserva sus vínculos y construye el contrato original.
export function buildPlan({packet,analysis,analysisInvocationId,proposal,planId,createdAt=new Date().toISOString()}){
 const view=designView(packet,analysis,proposal.version,analysisInvocationId);
 demand(proposal.analysisHash===view.analysisHash,'Análisis cambió desde la preparación');
 demand(proposal.cases.length>0,'No hay casos diseñados');
 const structured=proposal.cases.some(c=>Object.hasOwn(c,'oracleId'));
 demand(!structured||proposal.cases.every(c=>Object.hasOwn(c,'oracleId')),'Todos los casos del nuevo plan deben seleccionar oracleId');
 unique(proposal.cases.map(c=>c.id),'casos');
 unique(proposal.gaps.map(g=>`${g.requirementId}|${g.criterionId}|${g.device}`),'brechas');
 const ready=new Map(view.eligible.map(e=>[e.requirement.id,e]));
 const catalog=new Map(packet.catalog.map(c=>[c.criterion.id,c.criterion]));
 const coverage=new Set();
 const conditionCoverage=new Set();
 const usedCriteria=new Map();
 const testCases=proposal.cases.map(c=>{
  const e=ready.get(c.requirementId);demand(e,'Requisito no listo para diseño');
  demand(view.devices.includes(c.device),'Resolución fuera del alcance');
  const link=e.links.find(l=>l.criterionId===c.criterionId);demand(link&&link.directTools.includes(c.tool),'Herramienta no autorizada por el análisis');
  const criterion=catalog.get(c.criterionId);demand(criterion&&criterion.executionModes.includes(link.mode)&&CAPABILITIES[c.tool].mode===link.mode,'Modalidad incompatible');
  demand(c.id.startsWith(criterion.category==='ACCESSIBILITY'?'ACC-':'USA-'),'Prefijo de caso incompatible');
  demand(c.steps.every((s,i)=>s.order===i+1),'Orden de pasos inválido');
  unique(c.acceptanceIndices,'condiciones de aceptación');
  demand(c.acceptanceIndices.length>0&&c.acceptanceIndices.every(i=>Number.isInteger(i)&&i>=0&&i<e.acceptanceConditions.length),'Condición de aceptación desconocida');
  let binding, oracleContract;
  try {
   if(packet.system.target==='WEB'){demand(WEB_TOOLS.includes(c.tool)&&c.operationId===null,'Operación no disponible para WEB');demand(structured,'WEB exige oráculo estructurado');binding={tool:c.tool,args:{version:proposal.version,device:c.device,headed:false,targetUrl:resolveTarget(proposal.version,packet.system.baseUrl)}};if(WEB_TASK_TOOLS.includes(c.tool)){demand(c.oracleId==='WEB_UI_ASSERTIONS','Tarea WEB requiere oráculo declarativo');binding.args.webTask=validateWebTask(c.webTask,c.tool);}else demand(c.webTask===undefined,'Escaneo o inventario no admite tarea WEB');}else {demand(c.webTask===undefined,'Laboratorio histórico no admite tarea WEB');binding=bindOperation(c,proposal.version);}
   if(structured)oracleContract=buildOracleContract({oracleId:c.oracleId,operation:binding,executionMode:link.mode,criterionIds:[c.criterionId],acceptanceConditions:c.acceptanceIndices.map(i=>e.acceptanceConditions[i])});
  } catch(error){throw new Error(`${c.id} (${c.tool}): ${error.message}`);}
  coverage.add(`${c.requirementId}|${c.criterionId}|${c.device}`);
  c.acceptanceIndices.forEach(i=>conditionCoverage.add(`${c.requirementId}|${c.device}|${i}`));
  usedCriteria.set(criterion.id,criterion);
  return {id:c.id,title:c.title,objective:c.objective,type:criterion.category,priority:priority(e.requirement.priority,e.proposedPriority),mandatory:e.requirement.mandatory,requirementIds:[c.requirementId],criterionIds:[c.criterionId],preconditions:c.preconditions,testData:{operation:binding,device:c.device,...(oracleContract?{oracleContract}:{}),requirementAnalysis:{packetInvocationId:packet.invocationId,analysisInvocationId,analysisHash:view.analysisHash,acceptanceConditions:c.acceptanceIndices.map(i=>e.acceptanceConditions[i]),requiredEvidence:link.requiredEvidence,limitations:[...link.limitations,c.limitation]}},steps:c.steps,expectedResult:c.expectedResult,executionMode:link.mode,status:'DESIGNED'};
 });
 const gaps=new Map(proposal.gaps.map(g=>[`${g.requirementId}|${g.criterionId}|${g.device}`,g]));
 for(const [key,g] of gaps){demand(ready.get(g.requirementId)?.links.some(l=>l.criterionId===g.criterionId)&&view.devices.includes(g.device),'Brecha fuera del análisis');demand(!coverage.has(key),'Una brecha total no puede coincidir con un caso diseñado');}
 for(const e of view.eligible)for(const link of e.links)for(const device of view.devices){const key=`${e.requirement.id}|${link.criterionId}|${device}`;demand(coverage.has(key)||gaps.has(key),`Cobertura sin caso ni brecha explícita: ${key}`);}
 // No se omiten requisitos originales. Brechas y preguntas quedan dentro del plan que se revisa y hashea.
 const pendingQuestions=view.excluded.flatMap(e=>e.questions.map(q=>`${e.requirementId}: ${q}`));
 const conditionGaps=view.eligible.flatMap(e=>view.devices.flatMap(device=>e.acceptanceConditions.flatMap((condition,i)=>conditionCoverage.has(`${e.requirement.id}|${device}|${i}`)?[]:[`${e.requirement.id}/${device}: condición sin caso vinculado: ${condition}`])));
 const scopeLimitations=[...LIMITATIONS,"Los criterios de salida se proponen para los casos diseñados; no resuelven los requisitos excluidos ni las brechas.",...conditionGaps,...view.excluded.map(e=>`${e.requirementId}: ${e.disposition}. ${e.rationale}`),...proposal.gaps.map(g=>`${g.requirementId}/${g.criterionId}/${g.device}: SIN CASO. ${g.reason}`),...proposal.cases.map(c=>`${c.id}: ${c.limitation}`)];
 const baseUrl=packet.system.target==='WEB'?resolveTarget(proposal.version,packet.system.baseUrl):TARGETS[proposal.version];
 return {id:planId,...(packet.system.target==='WEB'?{productName:packet.system.name}:{}),name:proposal.name,description:proposal.description,objective:proposal.objective,productVersion:proposal.version,createdAt,scope:{baseUrl,includedPages:[new URL(baseUrl).pathname],excludedPages:[],limitations:scopeLimitations},requirements:packet.requirements,qualityCriteria:[...usedCriteria.values()],testCases,exitCriteria:{...proposal.exitCriteria,requireEvidence:true},pendingQuestions,status:'DRAFT'};
}

export function createTestDesignRunner({reportsRoot=ROOT,parseInput,parseAnalysis,parsePlan,savePlan}){
 async function load({packetInvocationId,analysisInvocationId}){
  demand(UUID.test(packetInvocationId)&&UUID.test(analysisInvocationId),'Identificador inválido');
  const root=join(reportsRoot,'mcp-requirements');await check(reportsRoot,true);await check(root,true);const dir=join(root,packetInvocationId);await check(dir,true);
  const saved=await readBounded(join(dir,'requirements-packet.json'));const packet=saved.packet;
  demand(packet?.type==='REQUIREMENTS_ANALYSIS_PACKET'&&packet.status==='PREPARED'&&packet.source==='MCP_TOOL'&&packet.invocationId===packetInvocationId&&packet.catalogVersion===CATALOG_VERSION&&saved.packetHash===hash(packet),'Paquete inconsistente');
  demand(hash(packet.catalog)===hash(getCatalog())&&hash(packet.capabilities)===hash(CAPABILITIES),'Catálogo inconsistente');
  parseInput({system:packet.system,requirements:packet.requirements});
  const record=await readBounded(join(dir,`analysis-${analysisInvocationId}.json`));
  demand(record.type==='REQUIREMENTS_ANALYSIS_VALIDATION'&&record.status==='VALIDATED_STRUCTURE'&&record.source==='MCP_TOOL'&&record.invocationId===analysisInvocationId&&record.packetInvocationId===packetInvocationId&&record.packetHash===saved.packetHash&&record.semanticAccuracyVerified===false&&record.planApproved===false&&record.executionPerformed===false,'Análisis inconsistente');
  const analysis=parseAnalysis(record.analysis);const validation=validateAnalysis(packet,analysis);
  for(const field of ['evaluated','readyForDesign','needsClarification','outOfScope','notExecutable'])demand(record[field]===validation[field],'Conteos del análisis inconsistentes');
  return {packet,analysis};
 }
 async function prepare(args){const {packet,analysis}=await load(args);return designView(packet,analysis,args.version,args.analysisInvocationId);}
 async function save(args){
  const {packet,analysis}=await load(args);
  const planId=`PLAN-${BigInt('0x'+randomBytes(12).toString('hex')).toString().padStart(3,'0')}`;
  const plan=parsePlan(buildPlan({packet,analysis,analysisInvocationId:args.analysisInvocationId,proposal:args.proposal,planId}));
  const root=join(reportsRoot,'test-plans');await mkdir(root,{recursive:true});await check(root,true);
  await mkdir(join(root,planId)); // reserva exclusiva, nunca sustituir plan previo
  const saved=await savePlan(plan,reportsRoot);
  return {type:'TEST_PLAN_DESIGN',status:'DRAFT',planId,planHash:saved.planHash,reportPath:saved.filePath,packetInvocationId:args.packetInvocationId,analysisInvocationId:args.analysisInvocationId,version:plan.productVersion,designedCases:plan.testCases.length,requirements:plan.requirements.length,excludedRequirements:analysis.evaluations.filter(e=>e.disposition!=='READY_FOR_DESIGN').map(e=>({requirementId:e.requirementId,disposition:e.disposition})),explicitGaps:args.proposal.gaps.length,structuredOracleCases:plan.testCases.filter(c=>c.testData.oracleContract).length,planApproved:false,executionPerformed:false,semanticAccuracyVerified:false,limitations:LIMITATIONS};
 }
 return {prepare,save};
}
