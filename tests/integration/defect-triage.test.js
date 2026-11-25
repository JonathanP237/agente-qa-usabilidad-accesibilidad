import test from 'node:test';
import assert from 'node:assert/strict';
import * as z from 'zod/v4';
import { readFile,mkdtemp,rm,appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { registerDefectTriageTools } from '../../mcp-server/tools/defect-triage-tools.js';
import { createDefectTriageService } from '../../core/defects/triage-service.js';
import { savePlan } from '../../core/storage/plan-store.js';
import { approvePlan } from '../../core/storage/approval-store.js';
import { startExecution,finishExecution } from '../../core/storage/execution-store.js';
import { saveEvidence } from '../../core/storage/evidence-store.js';
import { saveDefects } from '../../core/storage/defect-store.js';
import { sealExecution } from '../../core/storage/integrity-validator.js';

const executionId='523085f0-4784-4dc8-9c76-641fb6f47c0e';
test('MCP publica cuatro herramientas estrictas, sin aprobación y sin exigir arreglos vacíos',()=>{
 const m=new Map();registerDefectTriageTools({registerTool:(n,config,handler)=>m.set(n,{config,handler})},{});assert.equal(m.size,4);assert.ok(!m.has('approve_defect_triage'));
 const schema=m.get('validate_defect_triage').config.inputSchema,js=z.toJSONSchema(schema,{io:'input'});assert.ok(!js.required.includes('deferred'));assert.ok(!js.required.includes('proposals'));
 const base={executionId,packetHash:'a'.repeat(64)};assert.ok(schema.safeParse(base).success);assert.ok(!schema.safeParse({...base,approved:true}).success);assert.ok(!schema.safeParse({...base,deferred:null}).success);
});
test('Integra almacenamiento, evidencias formales, propuesta y revisión externa; impide sellado histórico y detecta manipulación',async t=>{
 const root=await mkdtemp(join(tmpdir(),'triage-integration-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const plan=JSON.parse(await readFile(new URL('../fixtures/phase12-plan.json',import.meta.url),'utf8'));
 for(const c of plan.testCases){c.testData.operation={tool:'scan_accessibility',args:{version:'1.0.1',device:c.testData.device,headed:false}};}
 const saved=await savePlan(plan,root);await approvePlan({planId:plan.id,approvedBy:'Revisor sintético',reviewedHash:saved.planHash},root);
 const execution=await startExecution(plan.id,{baseUrl:plan.scope.baseUrl,browser:'Chromium',browserVersion:'synthetic',operatingSystem:'synthetic'},root),results=[];
 for(const c of plan.testCases){
  const invocationId=randomUUID(),device=c.testData.device,version='1.0.1',targetUrl=plan.scope.baseUrl,tool='scan_accessibility';
  const scan={type:'ACCESSIBILITY_SCAN',source:'MCP_TOOL',invocationId,version,device,targetUrl,scenarioId:'INITIAL',status:'SCANNED',scanAttempted:true,engine:{version:'4.14.1'},summary:{categories:{violations:{ruleCount:1,nodeOccurrences:1}}},rawResults:{violations:[{id:'label-content-name-mismatch',tags:['wcag253'],nodes:[{target:['button'],impact:'serious',html:'<button>Agregar</button>'}]}],incomplete:[]}};
  const ev=await saveEvidence({executionId:execution.id,testCaseId:c.id,type:'JSON_REPORT',source:'TOOL',producer:tool,description:'Evidencia sintética de integración',content:JSON.stringify({type:'PLAN_AUTOMATED_EVIDENCE',tool,manifestOrReport:scan,operationReport:null}),metadata:{invocationId,version,device}},root);
  const date=new Date().toISOString();results.push({testCaseId:c.id,executionMode:c.executionMode,status:'FAILED',attempted:true,observedResult:'Infracción sintética',evidenceIds:[ev.id],startedAt:date,finishedAt:date,durationMs:0});
 }
 await finishExecution(execution.id,results,root);
 const service=createDefectTriageService(root),id=execution.id,packet=await service.prepare({executionId:id});assert.equal(packet.groups.length,1);assert.equal(packet.groups[0].occurrenceCount,2);assert.deepEqual(packet.groups[0].criterionIds,['WCAG-2.5.3']);
 const prop=await service.validate({executionId:id,packetHash:packet.packetHash,proposals:[{groupIds:[packet.groups[0].id],title:'Patrón sintético',description:'Una regla',severity:'HIGH',priority:'MEDIUM',impact:'Potencial',recommendation:'Revisar etiqueta',groupingRationale:'Misma regla',stepsToReproduce:['Escanear'],expectedResult:'Sin infracciones',actualResult:'Una infracción'}]});
 assert.equal((await service.defects({executionId:id})).defects,null);
 const review=await service.approve({executionId:id,packetHash:packet.packetHash,proposalHash:prop.proposalHash,reviewer:'Revisor sintético',decisions:[{proposalId:'PROP-001',decision:'CONFIRMED',reason:'Prueba de integración'}]});assert.equal(review.defects.length,1);
 assert.equal((await service.defects({executionId:id})).defects[0].evidenceIds.length,2);await assert.rejects(saveDefects(id,[],root),/triage v1/);await assert.rejects(sealExecution(id,root),/triage v1/);
 const ev=review.defects[0].evidenceIds[0];await appendFile(join(root,'executions',id,'evidences',`${ev}.json`),'alteración');await assert.rejects(service.get({executionId:id}),/modificada/);
});
