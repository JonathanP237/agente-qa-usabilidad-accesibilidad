import { randomUUID } from 'node:crypto';
import { lstat, open } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { calculateUsabilityMetrics } from './usability-metrics.js';
import { prepareHeuristicReview, validateHeuristicReview } from './heuristic-review.js';
import { REPORTS_ROOT, ROOTS, VERSIONS, DEVICES, TASK_IDS, RECOVERY_IDS, totalsFor, taskRow, recoveryRow } from './usability-execution-runner.js';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
function demand(ok,msg){if(!ok)throw new Error(msg);}
async function directory(path){const s=await lstat(path);demand(s.isDirectory()&&!s.isSymbolicLink(),'Directorio no autorizado');return path;}
async function read(path){const s=await lstat(path);demand(s.isFile()&&!s.isSymbolicLink()&&s.size<=2*1024*1024,'Archivo inválido o demasiado grande');const h=await open(path,'r');try{const t=await h.stat();demand(t.isFile()&&t.size<=2*1024*1024,'Archivo inválido');const b=Buffer.alloc(2*1024*1024+1);let n=0;while(n<b.length){const {bytesRead}=await h.read(b,n,b.length-n,null);if(!bytesRead)break;n+=bytesRead;}demand(n<b.length,'Archivo demasiado grande');return JSON.parse(b.subarray(0,n).toString('utf8'));}finally{await h.close();}}
const sourceNames={tasks:'usability-tasks',recovery:'error-recovery'};
const same=(a,b)=>isDeepStrictEqual(a,b);
export function createUsabilityReportRunner({writeJsonAtomic,reportsRoot=REPORTS_ROOT}){
    async function locate(root,id){demand(typeof id==='string'&&UUID.test(id),'Identificador inválido');await directory(reportsRoot);const parent=await directory(join(reportsRoot,root));return directory(join(parent,id));}
    async function load(kind,{sourceInvocationId,sourceKind='mcp'}){
        demand(['legacy','mcp'].includes(sourceKind),'Procedencia inválida');
        const dir=await locate(sourceKind==='mcp'?ROOTS[kind]:sourceNames[kind],sourceInvocationId), manifest=await read(join(dir,'summary.json'));
        const task=kind==='tasks', ids=task?TASK_IDS:RECOVERY_IDS, key=task?'task':'scenario', max=VERSIONS.length*DEVICES.length*ids.length;
        const origin=sourceKind==='mcp'?'MCP_TOOL':'LEGACY_SCRIPT_DIRECTORY';
        demand(manifest.invocationId===sourceInvocationId&&manifest.type===(task?'USABILITY_TASK_SUMMARY':'ERROR_RECOVERY_SUMMARY')&&manifest.measurementMode==='AUTOMATED'&&Array.isArray(manifest.summary)&&manifest.summary.length<=max&&manifest.totals&&(sourceKind==='legacy'||manifest.source==='MCP_TOOL'),'Manifiesto inválido');
        const planned=manifest.totals[task?'plannedTasks':'planned'];
        demand(Number.isInteger(planned)&&planned>=manifest.summary.length&&planned<=max&&planned>0,'Cobertura inválida');
        const seen=new Set(), executions=[];
        for(const row of manifest.summary){
            demand(VERSIONS.includes(row.version)&&DEVICES.includes(row.device)&&ids.includes(row[key]),'Alcance inválido');
            const name=`${row.version}-${row.device}-${row[key]}.json`;
            demand(row.report===name&&!seen.has(name),'Referencia inválida o duplicada');seen.add(name);
            const r=await read(join(dir,name));
            demand(r.invocationId===sourceInvocationId&&r.version===row.version&&r.device===row.device&&r[task?'taskId':'scenarioId']===row[key]&&r.status===row.status&&r.measurementMode==='AUTOMATED'&&r.type===(task?'USABILITY_TASK_EXECUTION':'ERROR_RECOVERY_EXECUTION')&&(sourceKind==='legacy'||r.source==='MCP_TOOL'),'Informe inconsistente');
            if(!task){demand(['RECOVERED','REJECTION_NOT_VERIFIED','RECOVERY_NOT_VERIFIED','BLOCKED','ERROR'].includes(r.status)&&r.metrics?.satisfaction===null&&Array.isArray(r.evidence),'Resultado de recuperación inválido');demand([true,false,null].includes(r.metrics.rejectionVerified)&&[true,false,null].includes(r.metrics.recoveryVerified),'Verificación inválida');demand(r.status!=='RECOVERED'||(r.metrics.rejectionVerified===true&&r.metrics.recoveryVerified===true),'Recuperación inconsistente');}
            const reconstructed=task?taskRow(r,name):recoveryRow(r,name);
            for(const [k,v] of Object.entries(reconstructed)){
                // Los scripts históricos pueden omitir campos opcionales nulos.
                demand(same(row[k]??null,v??null),`Observación inconsistente: ${name} / ${k}`);
            }
            executions.push({...r,sourceReport:name});
        }
        const totals=totalsFor(kind,manifest.summary,planned);
        for(const [k,v] of Object.entries(totals))demand(manifest.totals[k]===v,`Total inconsistente: ${k}`);
        if(sourceKind==='mcp'){
            const s=manifest.scope;demand(s&&Array.isArray(s.versions)&&Array.isArray(s.devices)&&Array.isArray(s.ids)&&[s.versions,s.devices,s.ids].every(a=>a.length&&new Set(a).size===a.length)&&s.versions.every(v=>VERSIONS.includes(v))&&s.devices.every(d=>DEVICES.includes(d))&&s.ids.every(i=>ids.includes(i))&&s.versions.length*s.devices.length*s.ids.length===planned&&manifest.summary.every(r=>s.versions.includes(r.version)&&s.devices.includes(r.device)&&s.ids.includes(r[key])),'Alcance del manifiesto inconsistente');
        }
        return {dir,manifest,executions,planned,origin};
    }
    async function metrics(args){
        const x=await load('tasks',args), m=calculateUsabilityMetrics(x.executions,x.planned), invocationId=randomUUID();
        const report={...m,invocationId,source:'MCP_TOOL',taskSource:x.origin,sourceInvocationId:x.manifest.invocationId,sourceDirectory:x.dir,sourceReports:x.executions.map(r=>r.sourceReport),generatedAt:new Date().toISOString()};
        const reportPath=join(reportsRoot,ROOTS.metrics,invocationId,'metrics.json');await writeJsonAtomic(reportPath,report);
        const {byVersionAndTask,byCombination,...compact}=report;return {...compact,reportPath};
    }
    async function prepare(args){
        const x=await load('recovery',args), packet=prepareHeuristicReview(x.manifest), invocationId=randomUUID();
        const report={...packet,invocationId,preparationSource:'MCP_TOOL',recoverySource:x.origin,sourceDirectory:x.dir,sourceCoverage:{planned:x.planned,processed:x.executions.length},generatedAt:new Date().toISOString()};
        // Se limita el contexto antes de entregarlo al modelo sin cambiar los originales.
        const compactEvidence=report.evidence.map(e=>({...e,observations:Object.fromEntries(Object.entries(e.observations).map(([k,v])=>[k,typeof v==='string'&&v.length>500?v.slice(0,500)+' [TRUNCADO]':v]))}));
        const reportPath=join(reportsRoot,ROOTS.heuristic,invocationId,'review-packet.json');await writeJsonAtomic(reportPath,report);
        return {...report,evaluations:report.evaluations.map(e=>e.evidenceIds.length?e:(({questions,...rest})=>rest)(e)),evidence:compactEvidence,reportPath,limitations:[...report.limitations,'Los textos de evidencia de la respuesta MCP pueden estar truncados.']};
    }
    async function validate({packetInvocationId,review}){
        const dir=await locate(ROOTS.heuristic,packetInvocationId), packet=await read(join(dir,'review-packet.json'));
        demand(packet.invocationId===packetInvocationId&&packet.preparationSource==='MCP_TOOL'&&['MCP_TOOL','LEGACY_SCRIPT_DIRECTORY'].includes(packet.recoverySource),'Paquete inconsistente');
        // Reconstruye el paquete desde sus fuentes: no acepta referencias proporcionadas por el modelo como hechos.
        const x=await load('recovery',{sourceInvocationId:packet.sourceInvocationId,sourceKind:packet.recoverySource==='MCP_TOOL'?'mcp':'legacy'});
        const original=prepareHeuristicReview(x.manifest);
        demand(same(packet.evidence,original.evidence)&&same(packet.evaluations,original.evaluations),'Paquete alterado o fuentes modificadas');
        demand(review&&Array.isArray(review.evaluations)&&review.evaluations.length<=20&&review.evaluations.every(e=>typeof e.rationale==='string'&&e.rationale.length<=1200&&(e.recommendation==null||typeof e.recommendation==='string'&&e.recommendation.length<=1200)&&Array.isArray(e.evidenceIds)&&e.evidenceIds.length<=8&&new Set(e.evidenceIds).size===e.evidenceIds.length),'Respuesta fuera de límites o referencias duplicadas');
        const result=validateHeuristicReview(packet,review), invocationId=randomUUID();
        const report={...result,invocationId,packetInvocationId,source:'MCP_TOOL',recoverySource:packet.recoverySource,review,generatedAt:new Date().toISOString()};
        const reportPath=join(dir,`validation-${invocationId}.json`);await writeJsonAtomic(reportPath,report);
        const {review:stored,...compact}=report;return {...compact,reportPath};
    }
    return {metrics,prepare,validate};
}
