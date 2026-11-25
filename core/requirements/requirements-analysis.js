import {WEB_TOOLS} from '../config/web-target.js';
import { getOracleCatalog } from '../execution/oracle-catalog.js';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCatalog, CAPABILITIES, CATALOG_VERSION } from './quality-catalog.js';

const ROOT=fileURLToPath(new URL('../../reports/mcp-requirements/',import.meta.url));
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LIMIT=1024*1024;
const canonical=v=>Array.isArray(v)?v.map(canonical):v!==null&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const hash=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const demand=(condition,message)=>{if(!condition)throw new Error(message);};
const unique=(items,label)=>demand(new Set(items).size===items.length,`Duplicados: ${label}`);
const limitations=['Validación estructural y de referencias; no comprueba la interpretación semántica ni autenticidad de los requisitos.','Catálogo parcial A/AA y referencias conceptuales ISO/Nielsen; no certifica cumplimiento.','Herramientas limitadas a UXA Store y objetivos predefinidos; una asociación no garantiza cobertura.','No ejecuta pruebas, no aprueba planes y no mide satisfacción humana.'];

// Las entradas ya deben haber sido validadas mediante los esquemas Zod del adaptador.
export function preparePacket(input, invocationId=randomUUID()){
 unique(input.requirements.map(r=>r.id),'requisitos');
 const catalog=getCatalog();
 return {type:'REQUIREMENTS_ANALYSIS_PACKET',status:'PREPARED',source:'MCP_TOOL',invocationId,catalogVersion:CATALOG_VERSION,generatedAt:new Date().toISOString(),...input,catalog,capabilities:CAPABILITIES,limitations:input.system.target==='WEB'?[...limitations.filter(x=>!x.startsWith('Herramientas limitadas')), 'WEB: escaneo inicial, inventario DOM y tareas UI declarativas en plan aprobado; recorridos adaptativos aún no soportados.']:limitations};
}
export function validateAnalysis(packet,analysis){
 demand(analysis.packetInvocationId===packet.invocationId,'Identificador de paquete incorrecto');
 const requirements=new Map(packet.requirements.map(r=>[r.id,r]));
 const catalog=new Map(packet.catalog.map(c=>[c.criterion.id,c]));
 unique(analysis.evaluations.map(e=>e.requirementId),'evaluaciones');
 demand(analysis.evaluations.length===requirements.size,'Debe evaluar exactamente todos los requisitos');
 for(const e of analysis.evaluations){
  demand(requirements.has(e.requirementId),`Requisito desconocido: ${e.requirementId}`);
  unique(e.links.map(l=>l.criterionId),'criterios por requisito');
  if(packet.system.target==='WEB')demand(e.links.every(l=>l.toolNames.every(t=>WEB_TOOLS.includes(t))),'Herramienta no disponible para WEB; registrar brecha o revisión manual');
  if(packet.system.target==='OTHER')demand(e.disposition!=='READY_FOR_DESIGN'&&e.links.every(l=>l.toolNames.length===0),'No se pueden ejecutar herramientas del laboratorio sobre otro sistema');
  if(e.disposition==='READY_FOR_DESIGN'){
   demand(e.verifiability==='VERIFIABLE'&&e.questions.length===0&&e.acceptanceConditions.length>0&&e.links.length>0,'Un requisito listo necesita condiciones, criterios y ausencia de preguntas bloqueantes');
   demand(e.links.some(l=>l.toolNames.length>0),'No hay método ejecutable propuesto');
  }
  if(e.disposition==='NEEDS_CLARIFICATION')demand(e.questions.length>0,'Faltan preguntas de aclaración');
  if(e.verifiability!=='VERIFIABLE')demand(e.disposition!=='READY_FOR_DESIGN','Requisito no verificable marcado listo');
  if(['OUT_OF_SCOPE','NOT_EXECUTABLE'].includes(e.disposition))demand(e.links.every(l=>l.toolNames.length===0),'No proponer ejecución fuera de alcance o no ejecutable');
  for(const l of e.links){
   const entry=catalog.get(l.criterionId);
   demand(entry,`Criterio desconocido: ${l.criterionId}`);
   unique(l.toolNames,'herramientas por criterio');
   if(l.toolNames.length===0)demand(l.mode==='MANUAL','Sin herramienta, registrar evaluación no disponible como MANUAL');
   else demand(l.mode!=='MANUAL','Una herramienta MCP no es una evaluación manual');
   demand(entry.criterion.executionModes.includes(l.mode),'Modalidad incompatible con criterio');
   for(const tool of l.toolNames){
    demand(Object.hasOwn(packet.capabilities,tool)&&entry.tools.includes(tool),`Herramienta no asociada al criterio: ${tool}${packet.system.target==='WEB'?' (WEB)':''}`);
    demand(packet.capabilities[tool].mode===l.mode,'Modalidad incompatible con herramienta');
   }
  }
 }
 return {type:'REQUIREMENTS_ANALYSIS_VALIDATION',status:'VALIDATED_STRUCTURE',packetInvocationId:packet.invocationId,evaluated:analysis.evaluations.length,readyForDesign:analysis.evaluations.filter(e=>e.disposition==='READY_FOR_DESIGN').length,needsClarification:analysis.evaluations.filter(e=>e.disposition==='NEEDS_CLARIFICATION').length,outOfScope:analysis.evaluations.filter(e=>e.disposition==='OUT_OF_SCOPE').length,notExecutable:analysis.evaluations.filter(e=>e.disposition==='NOT_EXECUTABLE').length,semanticAccuracyVerified:false,planApproved:false,executionPerformed:false,limitations:packet.system.target==='WEB'?packet.limitations:limitations};
}
async function check(path,directory){const stat=await lstat(path);demand(!stat.isSymbolicLink()&&(directory?stat.isDirectory():stat.isFile()),'Ruta no regular');return stat;}
export function createRequirementsRunner({writeJsonAtomic,reportsRoot=ROOT,parseInput,parseAnalysis,parseCriterion}){
 async function prepare(input){
  const packet=preparePacket(parseInput(input));
  packet.catalog.forEach(c=>parseCriterion(c.criterion));
  await mkdir(reportsRoot,{recursive:true}); await check(reportsRoot,true);
  const directory=join(reportsRoot,packet.invocationId);await mkdir(directory);await check(directory,true);
  const reportPath=join(directory,'requirements-packet.json');
  await writeJsonAtomic(reportPath,{packet,packetHash:hash(packet)});
  // Mantener el catálogo completo en disco y entregar una vista sin URLs repetidas.
  return {...packet,...(packet.system.target==='WEB'?{webCapabilities:{run_usability_tasks:'Secuencia UI declarativa aprobada',analyze_error_recovery:'Secuencia con comprobación de rechazo y recuperación',analyze_keyboard:'Secuencia solo teclado y comprobación de foco'}}:{}),catalog:packet.catalog.map(({criterion:c,tools})=>({id:c.id,name:c.name,description:c.description,standard:c.standard,reference:c.reference,level:c.conformityLevel,modes:c.executionModes,tools})),oracleCatalog:getOracleCatalog(packet.system.target==='WEB'),reportPath};
 }
 async function validate({packetInvocationId,analysis}){
  demand(UUID.test(packetInvocationId),'ID de paquete inválido');
  await check(reportsRoot,true);const directory=join(reportsRoot,packetInvocationId);await check(directory,true);
  const path=join(directory,'requirements-packet.json');const stat=await check(path,false);demand(stat.size<=LIMIT,'Paquete demasiado grande');
  const buffer=await readFile(path);demand(buffer.length<=LIMIT,'Paquete demasiado grande');const saved=JSON.parse(buffer.toString('utf8'));
  const packet=saved.packet;
  demand(packet?.invocationId===packetInvocationId&&packet.type==='REQUIREMENTS_ANALYSIS_PACKET'&&packet.source==='MCP_TOOL'&&packet.status==='PREPARED'&&packet.catalogVersion===CATALOG_VERSION&&saved.packetHash===hash(packet),'Paquete inconsistente o alterado');
  demand(hash(packet.catalog)===hash(getCatalog())&&hash(packet.capabilities)===hash(CAPABILITIES),'Catálogo inconsistente');
  parseInput({system:packet.system,requirements:packet.requirements});
  const parsed=parseAnalysis(analysis);const result=validateAnalysis(packet,parsed);const invocationId=randomUUID();
  const reportPath=join(directory,`analysis-${invocationId}.json`);
  await writeJsonAtomic(reportPath,{...result,invocationId,source:'MCP_TOOL',packetHash:saved.packetHash,analysis:parsed,generatedAt:new Date().toISOString()});
  return {...result,invocationId,source:'MCP_TOOL',reportPath};
 }
 return {prepare,validate};
}
