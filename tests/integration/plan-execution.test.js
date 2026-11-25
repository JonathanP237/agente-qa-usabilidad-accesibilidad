import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPlanExecution } from '../../core/execution/plan-execution.js';
import { loadPlan, savePlan } from '../../core/storage/plan-store.js';
import { approvePlan, loadApproval, verifyApproval } from '../../core/storage/approval-store.js';
import { startExecution, loadExecution, finishExecution, validateResultsAgainstPlan } from '../../core/storage/execution-store.js';
import { saveEvidence, verifyEvidence } from '../../core/storage/evidence-store.js';
import { TestExecutionSchema } from '../../core/schemas/test-execution.js';
import { writeJsonAtomic } from '../../core/storage/json-storage.js';
import { hashObject } from '../../core/utils/hash.js';
import { requireExecutionDirectory, requireDirectory, requireRegularFile } from '../../core/storage/execution-paths.js';
import { assertExecutionUnsealed, saveDefects } from '../../core/storage/defect-store.js';
import { sealExecution, verifyExecutionIntegrity } from '../../core/storage/integrity-validator.js';
import { fakeKeyboard } from '../fixtures/phase12-keyboard.js';
const fixture=JSON.parse(await readFile(new URL('../fixtures/phase12-plan.json',import.meta.url),'utf8'));
async function setup(t,opts){
    const root=await mkdtemp(join(tmpdir(),'uxa-exec-integration-'));t.after(()=>rm(root,{recursive:true,force:true}));
    const plan=structuredClone(fixture);const {planHash}=await savePlan(plan,root);
    let calls=0;
    const run=createPlanExecution({storageRoot:root,loadPlan,loadApproval,verifyApproval,startExecution,loadExecution,finishExecution,saveEvidence,verifyEvidence,validateExecution:e=>TestExecutionSchema.parse(e),validateResultsAgainstPlan,writeJsonAtomic,hashObject,requireExecutionDirectory,requireDirectory,requireRegularFile,assertExecutionUnsealed,runKeyboard:async args=>{calls++;return fakeKeyboard(root,args,opts);}});
    const approve=()=>approvePlan({planId:plan.id,approvedBy:'Responsable de prueba sintética',reviewedHash:planHash},root);
    const start=()=>run.start({planId:plan.id,planHash});
    return {root,plan,planHash,run,approve,start,calls:()=>calls};
}
test('Integra aprobación, casos, evidencia real en disco, cierre y sellado posterior con runner sintético',async t=>{
    const s=await setup(t);assert.equal((await s.run.getPlan({planId:s.plan.id})).approvalStatus,'MISSING');await assert.rejects(s.start(),/aprobación/);await s.approve();
    const {executionId}=await s.start();assert.equal((await s.run.getPlan({planId:s.plan.id})).approvalStatus,'APPROVED');
    for(const testCaseId of ['ACC-001','ACC-002'])assert.equal((await s.run.execute({executionId,testCaseId})).result.status,'PASSED');
    const final=await s.run.finish({executionId});assert.equal(final.status,'COMPLETED');assert.equal(final.evidenceCount,2);assert.equal(final.sealed,false);
    // Solo prueba el almacenamiento original; la herramienta MCP no autoriza ni sella.
    await saveDefects(executionId,[],s.root);await sealExecution(executionId,s.root);assert.equal((await verifyExecutionIntegrity(executionId,s.root)).valid,true);
    const {execution}=await loadExecution(executionId,s.root);const artifact=join(s.root,'executions',executionId,execution.evidences[0].artifactPath);await appendFile(artifact,'alterado');await assert.rejects(verifyExecutionIntegrity(executionId,s.root),/modificada/);
});
test('Rechaza cambios del plan aprobado antes de ejecutar una corrida ya iniciada',async t=>{
    const s=await setup(t);await s.approve();const {executionId}=await s.start();await savePlan({...s.plan,description:'Cambio posterior a la aprobación'},s.root);await assert.rejects(s.run.execute({executionId,testCaseId:'ACC-001'}),/aprobación/);assert.equal(s.calls(),0);
});
test('Integra veredicto negativo y cierre interrumpido sin perder trazabilidad',async t=>{
    const s=await setup(t,{after:'0',activationStatus:'FAILED'});await s.approve();const {executionId}=await s.start();assert.equal((await s.run.execute({executionId,testCaseId:'ACC-001'})).result.status,'FAILED');const end=await s.run.finish({executionId});assert.equal(end.status,'INTERRUPTED');assert.equal(end.counts.FAILED,1);assert.equal(end.counts.BLOCKED,1);assert.equal(end.evidenceCount,1);
});
