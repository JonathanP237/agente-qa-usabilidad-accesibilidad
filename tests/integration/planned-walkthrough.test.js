import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPlanExecution } from '../../core/execution/plan-execution.js';
import { WALK_EXPECTED } from '../../core/execution/planned-walkthrough.js';
import { createPlannedWalkthroughDriver } from '../../mcp-server/tools/walkthrough-tools.js';
import { loadPlan, savePlan } from '../../core/storage/plan-store.js';
import { approvePlan, loadApproval, verifyApproval } from '../../core/storage/approval-store.js';
import { startExecution, loadExecution, finishExecution, validateResultsAgainstPlan } from '../../core/storage/execution-store.js';
import { saveEvidence, verifyEvidence } from '../../core/storage/evidence-store.js';
import { TestExecutionSchema } from '../../core/schemas/test-execution.js';
import { writeJsonAtomic } from '../../core/storage/json-storage.js';
import { hashObject } from '../../core/utils/hash.js';
import { requireExecutionDirectory, requireDirectory, requireRegularFile } from '../../core/storage/execution-paths.js';
import { assertExecutionUnsealed } from '../../core/storage/defect-store.js';
const fixture=JSON.parse(await readFile(new URL('../fixtures/phase12-plan.json',import.meta.url),'utf8'));
const target='http://127.0.0.1:3000/v2/';
function makePlan(){
 const p=structuredClone(fixture);p.id='PLAN-1203';p.requirements=[{...p.requirements[0],description:WALK_EXPECTED,title:'Agregar teclado al carrito'}];p.qualityCriteria=[{...p.qualityCriteria[0],id:'ISO9241-EFFECTIVENESS',category:'USABILITY',standard:'ISO 9241-11:2018',reference:'Eficacia',name:'Eficacia',description:'Indicador técnico de logro del objetivo',conformityLevel:'NOT_APPLICABLE',executionModes:['AI_ASSISTED'],sourceUrl:'https://www.iso.org/standard/63500.html'}];p.pendingQuestions=[];
 const c=p.testCases[0];p.testCases=[{...c,id:'USA-201',title:'Recorrido cognitivo',objective:'Agregar exactamente un teclado mecánico al carrito',type:'USABILITY',executionMode:'AI_ASSISTED',criterionIds:['ISO9241-EFFECTIVENESS'],expectedResult:WALK_EXPECTED,preconditions:['Carrito vacío'],steps:[{order:1,action:'Observar, decidir, interactuar y solicitar verificación',expectedResult:WALK_EXPECTED}],testData:{device:'desktop',operation:{tool:'open_walkthrough',args:{version:'1.0.1',device:'desktop',goal:'Agregar exactamente un teclado mecánico al carrito',goalId:'GOAL-CART-001',headed:false}},requirementAnalysis:{acceptanceConditions:[WALK_EXPECTED]}}}];return p;
}
// HTML controlado; el controlador, navegador y almacenamiento son reales.
const html=`<!doctype html><html lang="es"><title>Laboratorio</title><button id="keyboard">Agregar teclado mecánico</button><span id="cart-count">0</span><section id="cart">Carrito vacío</section><script>document.querySelector('#keyboard').onclick=()=>{document.querySelector('#cart-count').textContent='1';document.querySelector('#cart').textContent='Teclado mecánico × 1';};</script></html>`;
async function launch(options){
 const b=await chromium.launch(options);
 return {version:()=>b.version(),close:()=>b.close(),newContext:async options=>{
  const ctx=await b.newContext(options);
  return {route:(...args)=>ctx.route(...args),newPage:async()=>{const page=await ctx.newPage();await page.route(target,r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html}));return page;}};
 }};
}
test('Integra Playwright real, recorrido planificado, aprobación, esquema y evidencia original',async t=>{
 const root=await mkdtemp(join(tmpdir(),'uxa-planned-integration-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const driver=createPlannedWalkthroughDriver({reportsDirectory:join(root,'mcp-planned-walkthrough'),launch});t.after(()=>driver.abort());
 const p=makePlan(),{planHash}=await savePlan(p,root);
 const run=createPlanExecution({storageRoot:root,loadPlan,loadApproval,verifyApproval,startExecution,loadExecution,finishExecution,saveEvidence,verifyEvidence,validateExecution:e=>TestExecutionSchema.parse(e),validateResultsAgainstPlan,writeJsonAtomic,hashObject,requireExecutionDirectory,requireDirectory,requireRegularFile,assertExecutionUnsealed,walkthrough:driver});
 await approvePlan({planId:p.id,approvedBy:'Responsable de prueba controlada',reviewedHash:planHash},root);
 const {executionId}=await run.start({planId:p.id,planHash});
 const opened=await run.execute({executionId,testCaseId:'USA-201'});assert.equal(opened.type,'PLANNED_WALKTHROUGH_STARTED');
 const q={executionId,testCaseId:'USA-201',sessionId:opened.sessionId};const control=opened.observation.controls.find(c=>c.text==='Agregar teclado mecánico');assert.ok(control);
 await run.interactPlanned({...q,observationId:opened.observation.observationId,controlId:control.controlId,action:'click',rationale:'El botón permite agregar el teclado.'});
 assert.equal((await run.verifyPlanned(q)).verification.status,'VERIFIED');
 assert.equal((await run.finishPlanned(q)).result.status,'PASSED');
 const final=await run.finish({executionId});assert.equal(final.status,'COMPLETED');assert.equal(final.evidenceCount,1);
 const {execution}=await loadExecution(executionId,root);const ev=execution.evidences[0];assert.equal(ev.source,'TOOL');assert.equal(ev.metadata.sessionId,q.sessionId);await verifyEvidence(executionId,ev,root);
 const original=JSON.parse(await readFile(join(root,'executions',executionId,ev.artifactPath),'utf8'));assert.equal(original.planBinding.executionId,executionId);assert.equal(original.history.filter(x=>x.event==='INTERACTION').length,1);
 const wrong=structuredClone(execution);wrong.evidences[0].producer='axe-core';assert.equal(TestExecutionSchema.safeParse(wrong).success,false);
 const manual=structuredClone(execution);manual.results[0].executionMode='MANUAL';assert.equal(TestExecutionSchema.safeParse(manual).success,false);
});
