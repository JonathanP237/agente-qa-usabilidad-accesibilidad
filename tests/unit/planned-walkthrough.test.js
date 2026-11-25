import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,rm,lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createPlanExecution } from '../../core/execution/plan-execution.js';
import { WALK_EXPECTED,bindWalkthrough,hasWalkthroughOracle } from '../../core/execution/planned-walkthrough.js';
import { evaluateGoal } from '../../core/usability/goal-verifier.js';
import { hashObject } from '../../core/utils/hash.js';
const url='http://127.0.0.1:3000/v2/',goal='Agregar exactamente un teclado mecánico al carrito',goalId='GOAL-CART-001';
const args={version:'1.0.1',device:'desktop',goal,goalId,headed:false};
const c={id:'USA-201',executionMode:'AI_ASSISTED',expectedResult:WALK_EXPECTED,testData:{device:'desktop',operation:{tool:'open_walkthrough',args},requirementAnalysis:{acceptanceConditions:[WALK_EXPECTED]}}};
const base={productVersion:'1.0.1',id:'PLAN-201',scope:{baseUrl:url,includedPages:['/v2/'],excludedPages:[]},testCases:[c]};
const state=count=>({status:'OBSERVED',url,cartCount:count,expectedProductPresent:count===1});
async function setup(t,opts={}){
 const root=await mkdtemp(join(tmpdir(),'uxa-walk-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const id=randomUUID(),hash='a'.repeat(64),dir=join(root,'executions',id),plan=structuredClone(base);await mkdir(dir,{recursive:true});
 let e={id,planId:plan.id,planHash:hash,productVersion:plan.productVersion,status:'RUNNING',results:[{testCaseId:c.id,executionMode:'AI_ASSISTED',status:'DESIGNED',attempted:false,evidenceIds:[]}],evidences:[]};
 let approved=true,report,obs,calls=0,fail=false;
 const observation=()=>({observationId:randomUUID(),url,controls:[{controlId:'C1',allowedActions:['click']}]});
 const verification=()=>evaluateGoal({goalId,initial:report.goalBaseline,final:state(opts.finalCount??1),completedInteractions:report.actionRequests});
 const driver={
  open:async(a,binding)=>{calls++;obs=observation();report={type:'AGENT_WALKTHROUGH',measurementMode:'AGENT_ASSISTED',...a,targetUrl:url,sessionId:randomUUID(),planBinding:binding,status:'ACTIVE',startedAt:new Date().toISOString(),goalBaseline:state(0),history:[{event:'INITIAL_OBSERVATION',observation:obs}],actionRequests:0,maxActions:8};return {sessionId:report.sessionId,status:'ACTIVE',goalId,observation:obs};},
  interact:async q=>{if(opts.interactionError)throw new Error('error de interacción');const x={...q,attempted:true,status:'ACTION_COMPLETED'};obs=observation();report.history.push({event:'INTERACTION',step:++report.actionRequests,request:{...q,agentRationale:q.rationale},execution:x,observation:obs});return {sessionId:report.sessionId,observation:obs};},
  verify:async()=>({sessionId:report.sessionId,verification:verification()}),
  close:async()=>{const v=verification();report.status='CLOSED';report.finishedAt=new Date().toISOString();report.goalVerification=v;report.goalVerified=v.goalVerified;report.history.push({event:'GOAL_VERIFICATION',phase:'BEFORE_CLOSE',verification:v});const folder=join(root,'mcp-planned-walkthrough',report.sessionId);await mkdir(folder,{recursive:true});const path=join(folder,'walkthrough.json');if(opts.tamper)opts.tamper(report);await writeFile(path,JSON.stringify(report));return {sessionId:report.sessionId,status:'CLOSED',report:path,goalVerification:v,goalVerified:v.goalVerified,interactionRequests:report.actionRequests,attempted:report.actionRequests,completed:report.actionRequests};},
  abort:async()=>{}
 };
 const run=createPlanExecution({storageRoot:root,loadPlan:async()=>({plan,planHash:hash}),loadApproval:async()=>({planHash:hash}),verifyApproval:async()=>{if(!approved)throw new Error('sin aprobación');return {plan,planHash:hash};},startExecution:async()=>e,loadExecution:async()=>({execution:structuredClone(e),plan}),finishExecution:async(_,results,__,status)=>e={...e,results,status},saveEvidence:async input=>({id:randomUUID(),...input,content:undefined}),verifyEvidence:async()=>{},validateExecution:v=>v,validateResultsAgainstPlan:()=>{},writeJsonAtomic:async(_,v)=>{if(fail)throw new Error('disco');e=v;},hashObject,requireExecutionDirectory:async()=>dir,requireDirectory:async p=>assert.ok((await lstat(p)).isDirectory()),requireRegularFile:async p=>assert.ok((await lstat(p)).isFile()),assertExecutionUnsealed:async()=>{},walkthrough:driver});
 const start=()=>run.execute({executionId:id,testCaseId:c.id});
 const open=async()=>{const r=await start();return {executionId:id,testCaseId:c.id,sessionId:r.sessionId};};
 const interact=q=>run.interactPlanned({...q,observationId:obs.observationId,controlId:'C1',action:'click',rationale:'Control pertinente a la tarea.'});
 return {run,plan,id,open,start,interact,approved:v=>approved=v,calls:()=>calls,fail:()=>fail=true};
}
test('Reconoce solo parámetros aprobados y objetivo conocido',()=>{assert.deepEqual(bindWalkthrough(base,c),args);assert.throws(()=>bindWalkthrough(base,{...c,testData:{...c.testData,operation:{tool:'open_walkthrough',args:{...args,version:'1.0.0'}}}}),/incompatibles/);assert.equal(hasWalkthroughOracle(c),true);});
test('No abre sin aprobación',async t=>{const s=await setup(t);s.approved(false);await assert.rejects(s.start(),/aprobación/);assert.equal(s.calls(),0);});
test('Apertura no equivale a veredicto y bloquea otro caso y cierre de corrida',async t=>{const s=await setup(t);const q=await s.open();const v=await s.run.status({executionId:s.id});assert.equal(v.pending,1);assert.equal(v.inFlight,true);await assert.rejects(s.start(),/sin confirmar/);await assert.rejects(s.run.finish({executionId:s.id}),/sin confirmar/);await s.run.abortPlanned(q);});
test('Rechaza una sesión ajena',async t=>{const s=await setup(t);const q=await s.open();await assert.rejects(s.interact({...q,sessionId:randomUUID()}),/no vinculada/);});
test('Revalida aprobación antes de interactuar y cerrar; permite abortar',async t=>{const s=await setup(t);const q=await s.open();s.approved(false);await assert.rejects(s.interact(q),/aprobación/);await assert.rejects(s.run.finishPlanned(q),/aprobación/);assert.equal((await s.run.abortPlanned(q)).result.status,'INCONCLUSIVE');});
test('Registra veredicto y evidencia de un recorrido verificado',async t=>{const s=await setup(t);const q=await s.open();await s.interact(q);assert.equal((await s.run.verifyPlanned(q)).verification.status,'VERIFIED');const r=await s.run.finishPlanned(q);assert.equal(r.result.status,'PASSED');assert.equal(r.result.evidenceIds.length,1);assert.equal((await s.run.finish({executionId:s.id})).status,'COMPLETED');await assert.rejects(s.run.finishPlanned(q),/no vinculada/);});
test('Conserva el objetivo no alcanzado',async t=>{const s=await setup(t,{finalCount:0});const q=await s.open();await s.interact(q);assert.equal((await s.run.finishPlanned(q)).result.status,'FAILED');});
test('Sin acciones completadas no afirma aprobación',async t=>{const s=await setup(t);const q=await s.open();assert.equal((await s.run.finishPlanned(q)).result.status,'INCONCLUSIVE');});
test('Condición desconocida conserva evidencia pero queda inconclusa',async t=>{const s=await setup(t);s.plan.testCases[0].expectedResult='Otra condición';const q=await s.open();await s.interact(q);const r=await s.run.finishPlanned(q);assert.equal(r.result.status,'INCONCLUSIVE');assert.equal(r.result.evidenceIds.length,1);});
test('Rechaza evidencia de otra corrida y conserva bloqueo',async t=>{const s=await setup(t,{tamper:r=>r.planBinding.executionId=randomUUID()});const q=await s.open();await s.interact(q);await assert.rejects(s.run.finishPlanned(q),/inconsistente/);assert.equal((await s.run.status({executionId:s.id})).inFlight,true);});
test('Rechaza un veredicto contradictorio con el verificador',async t=>{const s=await setup(t,{tamper:r=>{r.goalBaseline.cartCount=4;}});const q=await s.open();await s.interact(q);await assert.rejects(s.run.finishPlanned(q),/inconsistente|no coincide/);});
test('Fallo de persistencia conserva el bloqueo',async t=>{const s=await setup(t);const q=await s.open();await s.interact(q);s.fail();await assert.rejects(s.run.finishPlanned(q),/disco/);await assert.rejects(s.run.finish({executionId:s.id}),/sin confirmar/);});
test('Interacción incierta impide emitir veredicto y permite abortar',async t=>{const s=await setup(t,{interactionError:true});const q=await s.open();await assert.rejects(s.interact(q),/error de interacción/);await assert.rejects(s.run.finishPlanned(q),/incierta/);assert.equal((await s.run.abortPlanned(q)).result.status,'INCONCLUSIVE');});
