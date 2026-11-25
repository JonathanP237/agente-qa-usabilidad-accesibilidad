import test from 'node:test';
import * as z from 'zod/v4';
import assert from 'node:assert/strict';
import { readFile,mkdtemp,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SaveTestPlanMcpSchema, normalizeTestDesignMcpInput } from '../../core/planning/test-design-schema.js';
import { TestPlanSchema } from '../../core/schemas/test-plan.js';
import { savePlan,loadPlan } from '../../core/storage/plan-store.js';
import { approvePlan,verifyApproval } from '../../core/storage/approval-store.js';
import { hashObject } from '../../core/utils/hash.js';
import { buildOracleContract } from '../../core/execution/oracle-catalog.js';
import { registerTestDesignTools } from '../../mcp-server/tools/test-design-tools.js';
const legacy=JSON.parse(await readFile(new URL('../fixtures/phase12-plan.json',import.meta.url),'utf8'));
const draft={packetInvocationId:'5971b5a7-6cc4-4741-93a7-bb8fac4fc9fa',analysisInvocationId:'bcc453f4-0447-427c-85d8-22f511550779',proposal:{version:'1.0.1',analysisHash:'a'.repeat(64),name:'Ejemplo',description:'Prueba',objective:'Evaluar',gaps:[],exitCriteria:{minimumExecutionRate:100,minimumPassRate:100,noOpenCriticalDefects:true,mandatoryHighPriorityMustPass:true},cases:[{requirementId:'REQ-001',criterionId:'WCAG-2.1.1',device:'desktop',id:'ACC-001',tool:'analyze_keyboard',oracleId:'KEYBOARD_ACTIVATION',title:'Caso',objective:'Evaluar',preconditions:[],steps:[{order:1,action:'Ejecutar',expectedResult:'Observar'}],expectedResult:'Activación técnica',acceptanceIndices:[0],limitation:'Alcance parcial'}]}};
test('MCP exige oracleId y normaliza operationId solo para individuales',()=>{
 const d=structuredClone(draft);assert.equal(normalizeTestDesignMcpInput(d).proposal.cases[0].operationId,null);assert.equal(Object.hasOwn(d.proposal.cases[0],'operationId'),false);
 const c=d.proposal.cases[0];delete c.oracleId;assert.equal(SaveTestPlanMcpSchema.safeParse(d).success,false);c.oracleId='KEYBOARD_ACTIVATION';c.tool='run_usability_tasks';assert.throws(()=>normalizeTestDesignMcpInput(d));c.operationId='USA-001';c.oracleId='USABILITY_TASK_GOAL';assert.equal(normalizeTestDesignMcpInput(d).proposal.cases[0].operationId,'USA-001');c.oracleContract={};assert.equal(SaveTestPlanMcpSchema.safeParse(d).success,false);
});
test('Herramienta MCP publica el esquema nuevo',()=>{const registered=new Map();registerTestDesignTools({registerTool:(name,config)=>registered.set(name,config)});const schema=registered.get('save_test_plan').inputSchema;const json=z.toJSONSchema(schema,{io:'input'});const item=json.properties.proposal.properties.cases.items;assert.ok(item.required.includes('oracleId'));assert.ok(!item.required.includes('operationId'));});
test('Plan histórico conserva hash tras validación y los contratos se protegen por aprobación real',async()=>{
 const root=await mkdtemp(join(tmpdir(),'uxa-oracle-approval-'));try{
 const old=TestPlanSchema.parse(legacy),oldHash=hashObject(old);assert.equal((await savePlan(old,root)).planHash,oldHash);assert.equal((await loadPlan(old.id,root)).planHash,oldHash);
 const plan=structuredClone(old);plan.id='PLAN-999';for(const c of plan.testCases){c.expectedResult='Alcanzar y activar el control desde carrito vacío';c.testData.oracleContract=buildOracleContract({oracleId:'KEYBOARD_ACTIVATION',operation:c.testData.operation,executionMode:c.executionMode,criterionIds:c.criterionIds,acceptanceConditions:c.testData.requirementAnalysis.acceptanceConditions});}
 const saved=await savePlan(plan,root);await assert.rejects(verifyApproval(plan.id,root));await approvePlan({planId:plan.id,approvedBy:'Revisor de prueba',reviewedHash:saved.planHash},root);assert.equal((await verifyApproval(plan.id,root)).planHash,saved.planHash);
 const corrupted=structuredClone(plan);corrupted.testCases[0].testData.oracleContract.conditions.finalCount='2';assert.equal(TestPlanSchema.safeParse(corrupted).success,false);
 const mixed=structuredClone(plan);delete mixed.testCases[0].testData.oracleContract;assert.equal(TestPlanSchema.safeParse(mixed).success,false);
 plan.testCases[0].expectedResult='Cambio de descripción tras aprobación';await savePlan(plan,root);await assert.rejects(verifyApproval(plan.id,root));
 }finally{await rm(root,{recursive:true,force:true});}
});
