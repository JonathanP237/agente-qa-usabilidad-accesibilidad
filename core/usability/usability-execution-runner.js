import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tasks } from './usability-task-catalog.js';
import { scenarios } from './recovery-scenario-catalog.js';
import { calculateUsabilityMetrics } from './usability-metrics.js';

export const VERSIONS = ['1.0.0', '1.0.1'];
export const DEVICES = ['desktop', 'mobile'];
export const TASK_IDS = tasks.map(t => t.id);
export const RECOVERY_IDS = scenarios.map(t => t.id);
export const REPORTS_ROOT = fileURLToPath(new URL('../../reports/', import.meta.url));
export const ROOTS = { tasks: 'mcp-usability-tasks', recovery: 'mcp-error-recovery', metrics: 'mcp-usability-metrics', heuristic: 'mcp-heuristic-review' };
const VIEWPORTS = { desktop: {width:1440,height:900}, mobile:{width:390,height:844} };
const LIMITATIONS = ['Medición automatizada, no tiempos ni satisfacción de usuarios humanos.', 'Mobile representa una resolución, no un dispositivo físico.', 'Solo tareas y escenarios del laboratorio autorizado.'];
const message = e => e instanceof Error ? e.message : String(e);
export function selection(value, allowed, name) {
    if (!Array.isArray(value) || !value.length || value.length > allowed.length || new Set(value).size !== value.length || value.some(x => !allowed.includes(x))) throw new TypeError(`Selección inválida: ${name}`);
    return value;
}
export function taskRow(r, report) {
    return {version:r.version,device:r.device,task:r.taskId,status:r.status,stage:r.stage,planned:r.metrics.plannedActions,attempted:r.metrics.attemptedActions,completed:r.metrics.completedActions,goalAchieved:r.metrics.goalAchieved,durationMs:r.durationMs===null?null:Number(r.durationMs.toFixed(2)),report,screenshot:r.screenshot??null,evidenceError:r.evidenceError??null,error:r.error??null};
}
export function recoveryRow(r, report) {
    const o=r.observations, d=o?.invalidFieldDetails;
    return {version:r.version,device:r.device,scenario:r.scenarioId,status:r.status,rejectionVerified:r.metrics.rejectionVerified,recoveryVerified:r.metrics.recoveryVerified,recoveryActions:r.metrics.recoveryActions,recoveryMs:r.metrics.recoveryDurationMs,generalMessage:o?.generalMessage??null,fieldMessage:d?.fieldErrorMessage??null,fieldMessageVisible:d?.errorMessageVisible??null,ariaInvalid:d?.ariaInvalid??null,errorAssociated:d?.errorAssociated??null,validDataPreserved:o?.validDataPreserved??null,cartPreserved:o?.cartPreserved??null,capturedEvidence:r.evidence.filter(x=>x.status==='CAPTURED').length,evidenceErrors:r.evidence.filter(x=>x.status==='ERROR').length,observationError:r.observationError??null,report};
}
export function totalsFor(kind, rows, planned) {
    const count = s => rows.filter(r=>r.status===s).length;
    return kind==='tasks' ? {plannedTasks:planned,processedTasks:rows.length,tasksWithActionsAttempted:rows.filter(r=>r.attempted>0).length,passed:count('PASSED'),failed:count('FAILED'),blocked:count('BLOCKED'),errors:count('ERROR')} : {planned,processed:rows.length,rejectionVerified:rows.filter(r=>r.rejectionVerified===true).length,recovered:count('RECOVERED'),rejectionNotVerified:count('REJECTION_NOT_VERIFIED'),recoveryNotVerified:count('RECOVERY_NOT_VERIFIED'),blocked:count('BLOCKED'),errors:count('ERROR'),observationErrors:rows.filter(r=>r.observationError!==null).length};
}
function setupError(kind, item, error) {
    const base={measurementMode:'AUTOMATED',status:'ERROR',stage:'SETUP',error:message(error)};
    return kind==='tasks' ? {...base,type:'USABILITY_TASK_EXECUTION',taskId:item.id,goal:item.goal,durationMs:null,metrics:{plannedActions:item.steps.length,attemptedActions:0,completedActions:0,goalAchieved:null,satisfaction:null},steps:[],screenshot:null} : {...base,type:'ERROR_RECOVERY_EXECUTION',scenarioId:item.id,rejection:null,recovery:null,observations:null,observationError:null,evidence:[],metrics:{rejectionVerified:null,recoveryVerified:null,rejectionActions:null,recoveryActions:null,recoveryDurationMs:null,satisfaction:null}};
}
export function createUsabilityExecutionRunner({launch,runUsabilityTask,runErrorRecovery,writeJsonAtomic,reportsRoot=REPORTS_ROOT}) {
    return async function run(kind,args) {
        if (!['tasks','recovery'].includes(kind)) throw new TypeError('Tipo inválido');
        const versions=selection(args.versions,VERSIONS,'versions'), devices=selection(args.devices,DEVICES,'devices');
        const ids=kind==='tasks'?selection(args.taskIds,TASK_IDS,'taskIds'):selection(args.scenarioIds,RECOVERY_IDS,'scenarioIds');
        const {headed=false,collectEvidence=true}=args;
        if (typeof headed!=='boolean'||typeof collectEvidence!=='boolean') throw new TypeError('Opciones booleanas inválidas');
        const catalog=kind==='tasks'?tasks:scenarios;
        const invocationId=randomUUID(), directory=join(reportsRoot,ROOTS[kind],invocationId), reportPath=join(directory,'summary.json');
        const planned=versions.length*devices.length*ids.length;
        const rows=[], cleanupErrors=[], unpersistedOperations=[];
        let browser, fatal=null, attemptedOperations=0;
        const type=kind==='tasks'?'USABILITY_TASK_SUMMARY':'ERROR_RECOVERY_SUMMARY';
        try {
            await mkdir(directory,{recursive:true});
            browser=await launch({headless:!headed,timeout:15000});
            for (const version of versions) for (const device of devices) for (const id of ids) {
                const item=catalog.find(t=>t.id===id), prefix=`${version}-${device}-${id}`, targetUrl=`http://127.0.0.1:3000/${version==='1.0.0'?'v1':'v2'}/`, viewport={...VIEWPORTS[device]};
                const metadata={invocationId,source:'MCP_TOOL',version,device,targetUrl,viewport,browser:'Chromium',browserVersion:browser.version()};
                let context, result;
                attemptedOperations++;
                try {
                    context=await browser.newContext({viewport,locale:'es-CO'});
                    const page=await context.newPage(); page.setDefaultTimeout(5000);
                    const response=await page.goto(targetUrl,{waitUntil:'load',timeout:15000});
                    if (response?.status()!==200||page.url()!==targetUrl) throw new Error('No se pudo cargar el destino autorizado');
                    const capture=async (p,phase)=>{const name=`${prefix}${phase?'-'+phase:''}.png`;await p.screenshot({path:join(directory,name),fullPage:true,timeout:5000});return name;};
                    if (kind==='tasks') {
                        result=await runUsabilityTask(page,item);
                        result={...result,screenshot:null,evidenceError:null};
                        if(collectEvidence) try {result.screenshot=await capture(page);} catch(e){result.evidenceError=message(e);}
                    } else result=await runErrorRecovery(page,item,{capture:collectEvidence?capture:null});
                    if(page.url()!==targetUrl) {
                        const original=result;
                        result={...setupError(kind,item,new Error('El destino cambió durante la evaluación')),stage:'DESTINATION_CHECK',untrustedResult:original};
                        if(kind==='tasks') {result.metrics.attemptedActions=original.metrics.attemptedActions;result.metrics.completedActions=original.metrics.completedActions;result.durationMs=original.durationMs;}
                    }
                } catch(e) {result=setupError(kind,item,e);} finally {
                    if(context) try{await context.close();}catch(e){cleanupErrors.push({operation:prefix,resource:'context',error:message(e)});}
                }
                const record={...result,...metadata};
                const name=prefix+'.json';
                try {
                    if(kind==='tasks'){
                        if(record.type!=='USABILITY_TASK_EXECUTION'||record.taskId!==id||record.metrics?.plannedActions!==item.steps.length) throw new Error('Resultado de tarea inconsistente');
                        calculateUsabilityMetrics([record],1);
                    } else {
                        if(record.type!=='ERROR_RECOVERY_EXECUTION'||record.scenarioId!==id||record.measurementMode!=='AUTOMATED'||record.metrics?.satisfaction!==null||!['RECOVERED','REJECTION_NOT_VERIFIED','RECOVERY_NOT_VERIFIED','BLOCKED','ERROR'].includes(record.status)||!Array.isArray(record.evidence)||![true,false,null].includes(record.metrics.rejectionVerified)||![true,false,null].includes(record.metrics.recoveryVerified)||(record.status==='RECOVERED'&&(!record.metrics.rejectionVerified||!record.metrics.recoveryVerified))) throw new Error('Resultado de recuperación inconsistente');
                    }
                    const row=kind==='tasks'?taskRow(record,name):recoveryRow(record,name);
                    await writeJsonAtomic(join(directory,name),record); rows.push(row);
                } catch(e) {unpersistedOperations.push({version,device,id,error:message(e)});}
            }
        } catch(e) {fatal=message(e);} finally {
            if(browser) try{await browser.close();}catch(e){cleanupErrors.push({resource:'browser',error:message(e)});}
        }
        const totals=totalsFor(kind,rows,planned);
        const status=rows.length===0||totals.errors===rows.length?'ERROR':rows.length<planned||totals.errors>0||fatal?'PARTIAL':'EXECUTED';
        const report={type,invocationId,source:'MCP_TOOL',measurementMode:'AUTOMATED',status,generatedAt:new Date().toISOString(),headed,collectEvidence,scope:{versions,devices,ids},totals,attemptedOperations,notProcessedOperations:planned-attemptedOperations,summary:rows,cleanupErrors,unpersistedOperations,error:fatal,limitations:LIMITATIONS};
        try {await writeJsonAtomic(reportPath,report);}catch(e){return {type,invocationId,source:'MCP_TOOL',status:'ERROR',failedStage:'PERSISTENCE',error:message(e),reportPath:null};}
        // Las observaciones extensas permanecen en los informes; la revisión heurística las recupera por separado.
        const summary=kind==='tasks'?rows.map(({version,device,task,status,goalAchieved,attempted,completed,durationMs,report})=>({version,device,task,status,goalAchieved,attempted,completed,durationMs,report})):rows.map(({version,device,scenario,status,rejectionVerified,recoveryVerified,recoveryActions,recoveryMs,capturedEvidence,evidenceErrors,report})=>({version,device,scenario,status,rejectionVerified,recoveryVerified,recoveryActions,recoveryMs,capturedEvidence,evidenceErrors,report}));
        return {...report,summary,reportPath};
    };
}
