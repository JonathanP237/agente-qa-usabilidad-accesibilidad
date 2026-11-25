import { hasStructuredOracle, matchesStructuredOracle } from './oracle-catalog.js';
import { evaluateGoal, GOAL_ID, GOAL_DEFINITION } from '../usability/goal-verifier.js';
import { join, resolve } from 'node:path';
import { lstat, readFile } from 'node:fs/promises';
export const WALK_EXPECTED = 'El carrito pasa de cero a una unidad y contiene el teclado mecánico, según el verificador independiente.';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const demand=(v,m)=>{if(!v)throw new Error(m);};
const target=v=>({'1.0.0':'http://127.0.0.1:3000/v1/','1.0.1':'http://127.0.0.1:3000/v2/'})[v];
const sameUrl=(url,expected)=>typeof url==='string'&&url.split('#')[0]===expected;
export function bindWalkthrough(plan,c){
    if(c.executionMode!=='AI_ASSISTED'||c.testData?.operation?.tool!=='open_walkthrough')return null;
    const a=c.testData.operation.args;
    demand(a&&Object.keys(a).length===5&&Object.keys(a).every(k=>['version','device','goal','goalId','headed'].includes(k))&&target(a.version)&&a.version===plan.productVersion&&['desktop','mobile'].includes(a.device)&&a.device===c.testData.device&&a.goalId===GOAL_ID&&a.goal===GOAL_DEFINITION.description&&typeof a.headed==='boolean','Parámetros de recorrido incompatibles con el plan');
    return {...a};
}
export function hasWalkthroughOracle(c){
    if(hasStructuredOracle(c))return matchesStructuredOracle(c,'WALKTHROUGH_GOAL');
    const conditions=c.testData?.requirementAnalysis?.acceptanceConditions;
    return c.expectedResult===WALK_EXPECTED&&Array.isArray(conditions)&&conditions.length===1&&conditions[0]===WALK_EXPECTED;
}
export async function readWalkthrough({root,active,reply,requireDirectory,requireRegularFile,hashObject}){
    demand(UUID.test(active.sessionId)&&reply.sessionId===active.sessionId&&reply.status==='CLOSED','Cierre de sesión inconsistente');
    const dir=join(root,'mcp-planned-walkthrough',active.sessionId),path=join(dir,'walkthrough.json');
    demand(typeof reply.report==='string'&&resolve(reply.report)===resolve(path),'Ruta de recorrido no autorizada');
    await requireDirectory(root);await requireDirectory(join(root,'mcp-planned-walkthrough'));await requireDirectory(dir);await requireRegularFile(path);
    demand((await lstat(path)).size<=4*1024*1024,'Informe de recorrido demasiado grande');
    const content=await readFile(path);demand(content.length<=4*1024*1024,'Informe de recorrido demasiado grande');
    const r=JSON.parse(content.toString('utf8')),a=active.args;
    demand(r.type==='AGENT_WALKTHROUGH'&&r.measurementMode==='AGENT_ASSISTED'&&r.status==='CLOSED'&&r.sessionId===active.sessionId&&hashObject(r.planBinding)===hashObject(active.binding)&&r.version===a.version&&r.device===a.device&&r.goal===a.goal&&r.goalId===a.goalId&&r.headed===a.headed&&r.targetUrl===target(a.version),'Identidad o alcance del recorrido inconsistente');
    demand(Date.parse(r.startedAt)>=Date.parse(active.startedAt)&&Date.parse(r.finishedAt)>=Date.parse(r.startedAt),'Fechas de recorrido inconsistentes');
    demand(Array.isArray(r.history)&&r.history[0]?.event==='INITIAL_OBSERVATION'&&r.history[0].observation?.observationId&&sameUrl(r.history[0].observation.url,r.targetUrl),'Observación inicial inválida');
    const last=r.history.at(-1),v=r.goalVerification;
    demand(last?.event==='GOAL_VERIFICATION'&&last.phase==='BEFORE_CLOSE'&&hashObject(last.verification)===hashObject(v)&&hashObject(reply.goalVerification)===hashObject(v)&&r.goalVerified===v?.goalVerified&&reply.goalVerified===r.goalVerified,'Verificación final inconsistente');
    demand(hashObject(r.goalBaseline)===hashObject(v.initial),'Línea base inconsistente');
    const interactions=r.history.filter(e=>e.event==='INTERACTION');
    demand(Number.isInteger(r.actionRequests)&&r.actionRequests>=0&&r.actionRequests<=8&&r.actionRequests===interactions.length&&r.maxActions===8&&reply.interactionRequests===interactions.length,'Conteo de interacciones inconsistente');
    let prior=r.history[0].observation, completed=0, attempted=0;
    for(const [i,event] of interactions.entries()){
        const q=event.request,x=event.execution;
        demand(prior&&event.step===i+1&&q&&x&&x.observationId===q.observationId&&x.controlId===q.controlId&&x.action===q.action&&typeof x.attempted==='boolean','Historial de interacción inconsistente');
        demand(typeof q.agentRationale==='string'&&q.agentRationale.trim().length>0&&q.agentRationale.length<=350,'Justificación de acción ausente');
        if(x.attempted){demand(q.observationId===prior.observationId,'Acción intentada con observación desactualizada');attempted++;}
        if(x.status==='ACTION_COMPLETED'){
            demand(x.attempted&&prior.controls?.some(c=>c.controlId===q.controlId&&c.allowedActions?.includes(q.action)),'Acción completada sin control autorizado');completed++;
        }
        prior=event.observation;
        if(prior)demand(sameUrl(prior.url,r.targetUrl),'Observación fuera de alcance');
    }
    demand(reply.attempted===attempted&&reply.completed===completed,'Conteo de acciones inconsistente');
    for(const state of [v.initial,v.final])if(state?.status==='OBSERVED')demand(sameUrl(state.url,r.targetUrl),'Estado del objetivo fuera de alcance');
    const recomputed=evaluateGoal({goalId:r.goalId,initial:v.initial,final:v.final,completedInteractions:completed});
    demand(recomputed.status===v.status&&recomputed.goalVerified===v.goalVerified,'Veredicto no coincide con el verificador independiente');
    return {content,report:r,completed,attempted};
}
export function walkthroughVerdict(c,stored){
    const v=stored.report.goalVerification;
    const observedResult=JSON.stringify({goalId:stored.report.goalId,verificationStatus:v.status,goalVerified:v.goalVerified,initialCount:v.initial?.cartCount??null,finalCount:v.final?.cartCount??null,expectedProductPresent:v.final?.expectedProductPresent??null,completedInteractions:stored.completed});
    if(!hasWalkthroughOracle(c))return {status:'INCONCLUSIVE',observedResult,reason:'La condición de aceptación aprobada no tiene un oráculo registrado para este recorrido.'};
    if(stored.report.history.some(e=>e.event==='INTERACTION'&&(!e.observation||e.observationError)))return {status:'INCONCLUSIVE',observedResult,reason:'Historial con observaciones incompletas.'};
    if(v.status==='VERIFIED'&&v.goalVerified===true)return {status:'PASSED',observedResult};
    if(v.status==='NOT_ACHIEVED'&&v.goalVerified===false)return {status:'FAILED',observedResult,reason:v.reason};
    return {status:'INCONCLUSIVE',observedResult,reason:v.reason??'Objetivo no concluyente'};
}
