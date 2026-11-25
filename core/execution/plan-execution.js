import {resolvePlanTarget} from '../config/web-target.js';
import { hasStructuredOracle } from './oracle-catalog.js';
import { join, resolve } from 'node:path';
import { mkdir, rmdir, lstat, readFile, writeFile, unlink } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { platform, release } from 'node:os';
import { keyboardVerdict, hasKnownOracle } from './keyboard-verdict.js';
import { bindAutomated, readAutomatedEvidence, automatedVerdict, hasAutomatedOracle } from './automated-adapters.js';
import { bindWalkthrough, hasWalkthroughOracle, readWalkthrough, walkthroughVerdict } from './planned-walkthrough.js';
const TARGETS=Object.freeze({'1.0.0':'http://127.0.0.1:3000/v1/','1.0.1':'http://127.0.0.1:3000/v2/'});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const pending=r=>['DESIGNED','READY'].includes(r.status);
const demand=(v,m)=>{if(!v)throw new Error(m);};
const errorText=e=>String(e?.message??e).slice(0,1000);
function targetFor(plan) {
    const url=resolvePlanTarget(plan);
    demand(plan.scope.baseUrl===url && plan.scope.includedPages.some(p=>new URL(p,url).href===url) && !plan.scope.excludedPages.some(p=>new URL(p,url).href===url),'Alcance no autorizado');
    return url;
}
function binding(plan,c) {
    const op=c.testData?.operation, a=op?.args;
    if(c.executionMode!=='AUTOMATED'||op?.tool!=='analyze_keyboard'||a?.webTask!==undefined) return null;
    demand(a && Object.keys(a).every(k=>['version','device','headed'].includes(k)) && a.version===plan.productVersion && ['desktop','mobile'].includes(a.device) && a.device===c.testData.device && typeof a.headed==='boolean','Parámetros de teclado incompatibles con el plan');
    targetFor(plan);
    return {version:a.version,device:a.device,headed:a.headed};
}
function view(e) {
    const results=e.results.map(r=>({testCaseId:r.testCaseId,status:r.status,attempted:r.attempted,evidenceIds:r.evidenceIds,...(r.reason?{reason:r.reason}:{})}));
    const counts={};for(const r of results)counts[r.status]=(counts[r.status]??0)+1;
    return {executionId:e.id,planId:e.planId,planHash:e.planHash,productVersion:e.productVersion,status:e.status,planned:results.length,pending:e.results.filter(pending).length,attempted:results.filter(r=>r.attempted).length,counts,results,evidenceCount:e.evidences.length};
}
// Dependencias originales inyectadas: nunca se reciben resultados ni rutas del cliente MCP.
export function createPlanExecution({storageRoot,loadPlan,loadApproval,verifyApproval,startExecution,loadExecution,finishExecution,saveEvidence,verifyEvidence,validateExecution,validateResultsAgainstPlan,writeJsonAtomic,hashObject,requireExecutionDirectory,requireDirectory,requireRegularFile,assertExecutionUnsealed,runKeyboard,automatedRunners={},walkthrough=null}) {
    let activeWalkthrough=null, openingWalkthrough=false;
    function walkBinding(plan,c){const a=bindWalkthrough(plan,c);if(a)targetFor(plan);return walkthrough?a:null;}
    function alternative(plan,c){const b=bindAutomated(plan,c,automatedRunners);if(b)targetFor(plan);return b;}
    function oracleRegistered(plan,c){
        return Boolean((binding(plan,c)&&typeof runKeyboard==='function'&&hasKnownOracle(c))||hasAutomatedOracle(c,alternative(plan,c))||(walkBinding(plan,c)&&hasWalkthroughOracle(c)));
    }
    function assertStructuredPlan(plan){
        if(!plan.testCases.some(hasStructuredOracle))return; // compatibilidad histórica
        for(const c of plan.testCases)demand(hasStructuredOracle(c)&&oracleRegistered(plan,c),`Caso ${c.id}: contrato de oráculo no registrado o incompatible`);
    }
    async function getPlan({planId}) {
        const {plan,planHash}=await loadPlan(planId,storageRoot);targetFor(plan);
        let approvalStatus='MISSING';
        try {const a=await loadApproval(planId,storageRoot);approvalStatus=a.planHash===planHash?'APPROVED':'STALE';}catch(e){if(e.code!=='ENOENT')throw e;}
        return {type:'TEST_PLAN_STATUS',planId,planHash,approvalStatus,version:plan.productVersion,scope:plan.scope,pendingQuestions:plan.pendingQuestions,exitCriteria:plan.exitCriteria,cases:plan.testCases.map(c=>({testCaseId:c.id,priority:c.priority,mandatory:c.mandatory,requirementIds:c.requirementIds,criterionIds:c.criterionIds,operation:c.testData.operation??null,expectedResult:c.expectedResult,executionMode:c.executionMode,supported:Boolean(binding(plan,c))||Boolean(alternative(plan,c))||Boolean(walkBinding(plan,c)),...(hasStructuredOracle(c)?{oracleContract:c.testData.oracleContract,acceptanceConditions:c.testData.requirementAnalysis?.acceptanceConditions}:{}),oracleRegistered:oracleRegistered(plan,c)}))};
    }
    async function start({planId,planHash}) {
        const a=await verifyApproval(planId,storageRoot);demand(a.planHash===planHash,'El hash solicitado no coincide con la aprobación');
        const baseUrl=targetFor(a.plan);assertStructuredPlan(a.plan);for(const c of a.plan.testCases){binding(a.plan,c);alternative(a.plan,c);walkBinding(a.plan,c);}
        const e=await startExecution(planId,{baseUrl,browser:'Chromium',browserVersion:'NOT_OBSERVED_AT_START',operatingSystem:`${platform()} ${release()}`},storageRoot);
        demand(e.planHash===planHash,'El plan cambió durante el inicio; no se ejecutaron casos');
        return {type:'TEST_EXECUTION_STARTED',...view(e)};
    }
    async function locked(id,action) {
        const dir=await requireExecutionDirectory(id,storageRoot);
        const lock=join(dir,'.orchestration-lock');
        try{await mkdir(lock);}catch(e){if(e.code==='EEXIST')throw new Error('Corrida ocupada o bloqueo residual; revisar antes de continuar');throw e;}
        try{return await action(dir);}finally{await rmdir(lock);}
    }
    async function assertNoClaim(dir){try{await lstat(join(dir,'.case-in-flight'));}catch(e){if(e.code==='ENOENT')return;throw e;}throw new Error('Existe un intento sin confirmar; no repetir ni finalizar hasta revisar almacenamiento y evidencias');}
    async function persist(dir,current,result,evidence){
        const next=validateExecution({...current.execution,results:current.execution.results.map(r=>r.testCaseId===result.testCaseId?result:r),evidences:[...current.execution.evidences,...(evidence?[evidence]:[])]});
        validateResultsAgainstPlan(current.plan,next.results);
        await writeJsonAtomic(join(dir,'execution.json'),next);return next;
    }
    async function evidenceFor(id,c,reply,args,startedAt) {
        demand(reply && UUID.test(reply.invocationId),'Identificador de análisis inválido');
        const folder=join(storageRoot,'mcp-keyboard-analysis');const dir=join(folder,reply.invocationId);const path=join(dir,'keyboard-analysis.json');
        demand(typeof reply.reportPath==='string'&&resolve(reply.reportPath)===resolve(path),'El informe no corresponde a la ruta autorizada');
        await requireDirectory(folder);await requireDirectory(dir);await requireRegularFile(path);
        const stat=await lstat(path);demand(stat.size<=16*1024*1024,'Informe demasiado grande');
        const content=await readFile(path);demand(content.length<=16*1024*1024,'Informe demasiado grande');const report=JSON.parse(content.toString('utf8'));
        demand(report.type==='KEYBOARD_ANALYSIS'&&report.source==='MCP_TOOL'&&report.invocationId===reply.invocationId&&report.version===args.version&&report.device===args.device&&report.headed===args.headed&&report.targetUrl===TARGETS[args.version]&&report.scenarioId==='INITIAL'&&report.status===reply.status&&hashObject(report.summary)===hashObject(reply.summary)&&Date.parse(report.startedAt)>=Date.parse(startedAt)&&Date.parse(report.finishedAt)>=Date.parse(report.startedAt),'Informe de teclado inconsistente con la operación');
        const evidence=await saveEvidence({executionId:id,testCaseId:c.id,type:'JSON_REPORT',source:'TOOL',producer:'analyze_keyboard',description:'Informe original de navegación y activación; incluye trazas y referencias a capturas, no los PNG físicos.',content,metadata:{invocationId:reply.invocationId,version:args.version,device:args.device}},storageRoot);
        await verifyEvidence(id,evidence,storageRoot);return {report,evidence};
    }
    async function execute({executionId,testCaseId}) {
        return locked(executionId,async dir=>{
            await assertExecutionUnsealed(dir);await assertNoClaim(dir);
            const current=await loadExecution(executionId,storageRoot);const e=current.execution;
            demand(e.status==='RUNNING','La corrida no está activa');
            const a=await verifyApproval(e.planId,storageRoot);demand(a.planHash===e.planHash,'El plan vigente cambió');
            const c=current.plan.testCases.find(c=>c.id===testCaseId);const previous=e.results.find(r=>r.testCaseId===testCaseId);
            demand(c&&previous,'Caso inexistente en la corrida');demand(pending(previous),'El caso ya fue procesado; no se permite repetirlo');
            assertStructuredPlan(current.plan);
            const args=binding(current.plan,c);const extra=alternative(current.plan,c);const walk=walkBinding(current.plan,c);const base={testCaseId,executionMode:c.executionMode,evidenceIds:[]};
            if(walk)return openPlanned(dir,current,c,walk);
            if(!args&&!extra){const result={...base,status:'BLOCKED',attempted:false,reason:'La fase 12C no dispone de un adaptador planificado para esta operación o modalidad.'};await persist(dir,current,result,null);return {type:'TEST_CASE_EXECUTION',executionId,result};}
            const claim=join(dir,'.case-in-flight');await writeFile(claim,JSON.stringify({testCaseId,planHash:e.planHash,startedAt:new Date().toISOString()}),{flag:'wx'});
            const startedAt=new Date().toISOString(),start=performance.now();let reply,evidence=null,verdict;
            try {reply=extra?(extra.genericWeb?await automatedRunners.webTask(extra.args,extra.tool):await automatedRunners[extra.tool](extra.args)):await runKeyboard(args);}catch(err){verdict={status:'ERROR',reason:errorText(err)};}
            if(!verdict){
                if(reply?.status==='ERROR'&&!reply.reportPath){verdict={status:'ERROR',reason:errorText(reply.error??'No se persistió el informe técnico')};}
                else {
                    // Un fallo de lectura o persistencia mantiene la marca: no se simula un veredicto ni se reintenta.
                    if(extra){
                        const stored=await readAutomatedEvidence({binding:extra,reply,storageRoot,startedAt,requireDirectory,requireRegularFile,hashObject});
                        evidence=await saveEvidence({executionId,testCaseId:c.id,type:'JSON_REPORT',source:'TOOL',producer:extra.tool,description:extra.genericWeb?'Contrato web aprobado e historial de observaciones originales; no incluye PNG.':'Informe técnico y, si aplica, operación original; referencias a PNG, no archivos físicos.',content:stored.content,metadata:{invocationId:reply.invocationId,version:extra.version,device:extra.device}},storageRoot);
                        await verifyEvidence(executionId,evidence,storageRoot);verdict=automatedVerdict(c,extra,stored);
                    } else {const stored=await evidenceFor(executionId,c,reply,args,startedAt);evidence=stored.evidence;verdict=keyboardVerdict(c,stored.report);}
                }
            }
            const result={...base,...verdict,attempted:true,startedAt,finishedAt:new Date().toISOString(),durationMs:performance.now()-start,evidenceIds:evidence?[evidence.id]:[]};
            await persist(dir,current,result,evidence);await unlink(claim);
            return {type:'TEST_CASE_EXECUTION',executionId,result};
        });
    }
    async function openPlanned(dir,current,c,args){
        demand(!activeWalkthrough&&!openingWalkthrough,'Ya existe un recorrido planificado activo');
        openingWalkthrough=true;
        const e=current.execution,executionId=e.id,testCaseId=c.id;
        const startedAt=new Date().toISOString(),start=performance.now(),claim=join(dir,'.case-in-flight');
        const binding={executionId,testCaseId,planId:e.planId,planHash:e.planHash};
        try {
            await writeFile(claim,JSON.stringify({...binding,startedAt,mode:'AI_ASSISTED'}),{flag:'wx'});
            let reply;
            try {reply=await walkthrough.open(structuredClone(args),structuredClone(binding));}catch(err){
                // Si la apertura falla, no se inventa evidencia; si la limpieza falla, permanece el bloqueo.
                await walkthrough.abort();
                const result={testCaseId,executionMode:'AI_ASSISTED',status:'ERROR',attempted:true,startedAt,finishedAt:new Date().toISOString(),durationMs:performance.now()-start,evidenceIds:[],reason:errorText(err)};
                await persist(dir,current,result,null);await unlink(claim);
                return {type:'TEST_CASE_EXECUTION',executionId,result};
            }
            activeWalkthrough={binding,args,startedAt,start,sessionId:reply.sessionId,closing:false};
            demand(UUID.test(reply.sessionId)&&reply.status==='ACTIVE'&&reply.goalId===args.goalId,'Inicio de recorrido inconsistente');
            return {...reply,type:'PLANNED_WALKTHROUGH_STARTED',executionId,testCaseId,executionMode:'AI_ASSISTED',caseStatus:'IN_PROGRESS'};
        }finally{openingWalkthrough=false;}
    }
    async function withWalk(request,action,{authorize=true}={}){
        return locked(request.executionId,async dir=>{
            const active=activeWalkthrough;
            demand(active&&active.binding.executionId===request.executionId&&active.binding.testCaseId===request.testCaseId&&active.sessionId===request.sessionId,'Sesión no vinculada al caso y corrida activos');
            await assertExecutionUnsealed(dir);await requireRegularFile(join(dir,'.case-in-flight'));
            const claim=JSON.parse(await readFile(join(dir,'.case-in-flight'),'utf8'));
            demand(claim.mode==='AI_ASSISTED'&&claim.startedAt===active.startedAt&&Object.entries(active.binding).every(([k,v])=>claim[k]===v),'Marca de recorrido inconsistente');
            const current=await loadExecution(request.executionId,storageRoot),e=current.execution;
            const c=current.plan.testCases.find(c=>c.id===request.testCaseId),previous=e.results.find(r=>r.testCaseId===request.testCaseId);
            demand(e.status==='RUNNING'&&e.planId===active.binding.planId&&e.planHash===active.binding.planHash&&c&&pending(previous),'La corrida o el caso no están activos');
            if(authorize){assertStructuredPlan(current.plan);const a=await verifyApproval(e.planId,storageRoot);demand(a.planHash===e.planHash,'El plan vigente cambió');demand(hashObject(walkBinding(current.plan,c))===hashObject(active.args),'Parámetros aprobados inconsistentes');}
            demand(!active.closing,'Cierre o persistencia inciertos; requiere revisión local');
            if(authorize)demand(!active.uncertain,'Interacción incierta; aborta el recorrido sin emitir veredicto');
            return action({active,current,c,dir});
        });
    }
    async function interactPlanned(request){return withWalk(request,async ({active})=>{
        const {sessionId,observationId,controlId,action,value,rationale}=request;
        demand(typeof rationale==='string'&&rationale.trim().length>0&&rationale.length<=350,'Justificación de acción requerida');
        let reply;try{reply=await walkthrough.interact({sessionId,observationId,controlId,action,rationale:rationale.trim(),...(value===undefined?{}:{value})});}catch(err){active.uncertain=true;throw err;}
        demand(reply.sessionId===active.sessionId,'Respuesta de otra sesión');return {...reply,executionId:request.executionId,testCaseId:request.testCaseId};
    });}
    async function verifyPlanned(request){return withWalk(request,async ({active})=>{
        let reply;try{reply=await walkthrough.verify({sessionId:active.sessionId});}catch(err){active.uncertain=true;throw err;}demand(reply.sessionId===active.sessionId,'Respuesta de otra sesión');return {...reply,executionId:request.executionId,testCaseId:request.testCaseId};
    });}
    async function finishPlanned(request){return withWalk(request,async ({active,current,c,dir})=>{
        active.closing=true;
        let reply;try{reply=await walkthrough.close({sessionId:active.sessionId});}catch(err){try{await walkthrough.abort();}catch{/* El bloqueo permanece para revisión local. */}throw err;}
        const stored=await readWalkthrough({root:storageRoot,active,reply,requireDirectory,requireRegularFile,hashObject});
        const evidence=await saveEvidence({executionId:request.executionId,testCaseId:c.id,type:'JSON_REPORT',source:'TOOL',producer:'planned_walkthrough',description:'Historial del recorrido planificado y verificación independiente del objetivo.',content:stored.content,metadata:{sessionId:active.sessionId,goalId:active.args.goalId,planHash:active.binding.planHash,version:active.args.version,device:active.args.device}},storageRoot);
        await verifyEvidence(request.executionId,evidence,storageRoot);
        const result={testCaseId:c.id,executionMode:'AI_ASSISTED',...walkthroughVerdict(c,stored),attempted:true,startedAt:active.startedAt,finishedAt:new Date().toISOString(),durationMs:performance.now()-active.start,evidenceIds:[evidence.id]};
        await persist(dir,current,result,evidence);await unlink(join(dir,'.case-in-flight'));activeWalkthrough=null;
        return {type:'TEST_CASE_EXECUTION',executionId:request.executionId,sessionId:active.sessionId,result};
    });}
    async function abortPlanned(request){return withWalk(request,async ({active,current,c,dir})=>{
        active.closing=true;await walkthrough.abort();
        const result={testCaseId:c.id,executionMode:'AI_ASSISTED',status:'INCONCLUSIVE',attempted:true,startedAt:active.startedAt,finishedAt:new Date().toISOString(),durationMs:performance.now()-active.start,evidenceIds:[],reason:'Recorrido interrumpido sin emitir veredicto; revisar informe de sesión si fue persistido.'};
        await persist(dir,current,result,null);await unlink(join(dir,'.case-in-flight'));activeWalkthrough=null;
        return {type:'TEST_CASE_EXECUTION',executionId:request.executionId,sessionId:active.sessionId,result};
    },{authorize:false});}
    async function status({executionId}){const {execution}=await loadExecution(executionId,storageRoot);const dir=await requireExecutionDirectory(executionId,storageRoot);let inFlight=false;try{await lstat(join(dir,'.case-in-flight'));inFlight=true;}catch(e){if(e.code!=='ENOENT')throw e;}return {type:'TEST_EXECUTION_STATUS',...view(execution),inFlight,...(activeWalkthrough?.binding.executionId===executionId?{activeWalkthrough:{testCaseId:activeWalkthrough.binding.testCaseId,sessionId:activeWalkthrough.sessionId,closing:activeWalkthrough.closing}}:{})};}
    async function finish({executionId}) {
        return locked(executionId,async dir=>{
            await assertExecutionUnsealed(dir);await assertNoClaim(dir);
            const {execution}=await loadExecution(executionId,storageRoot);demand(execution.status==='RUNNING','La corrida no está activa');
            const interrupted=execution.results.some(r=>pending(r)||r.status==='BLOCKED');
            const results=execution.results.map(r=>pending(r)?{...r,status:'BLOCKED',reason:'Caso no ejecutado antes del cierre'}:r);
            const final=await finishExecution(executionId,results,storageRoot,interrupted?'INTERRUPTED':'COMPLETED');
            return {type:'TEST_EXECUTION_FINISHED',...view(final),sealed:false,triagePending:true,limitations:['COMPLETED no implica que todas las pruebas hayan aprobado.','El sellado final se realizará después de revisar defectos.','Los resultados se limitan a los contratos técnicos aprobados, no a la conformidad WCAG ni a la satisfacción humana.']};
        });
    }
    return {getPlan,start,execute,status,finish,interactPlanned,verifyPlanned,finishPlanned,abortPlanned};
}
