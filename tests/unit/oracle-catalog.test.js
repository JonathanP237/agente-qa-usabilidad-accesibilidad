import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildOracleContract, getOracleCatalog, matchesStructuredOracle } from '../../core/execution/oracle-catalog.js';
import { bindOperation, buildPlan, designView } from '../../core/planning/test-design.js';
import { preparePacket } from '../../core/requirements/requirements-analysis.js';
import { bindAutomated, hasAutomatedOracle, automatedVerdict } from '../../core/execution/automated-adapters.js';
import { hasKnownOracle, keyboardVerdict } from '../../core/execution/keyboard-verdict.js';
import { hasWalkthroughOracle, walkthroughVerdict } from '../../core/execution/planned-walkthrough.js';
import { createPlanExecution } from '../../core/execution/plan-execution.js';
import { hashObject } from '../../core/utils/hash.js';
import { keyboardReport } from '../fixtures/phase12-keyboard.js';
const version='1.0.1',device='desktop';
const specs=[
 ['scan_accessibility',null,'ACCESSIBILITY_ZERO_VIOLATIONS','WCAG-1.4.3'],
 ['scan_accessibility_states','CART','ACCESSIBILITY_ZERO_VIOLATIONS','WCAG-4.1.3'],
 ['run_usability_tasks','USA-001','USABILITY_TASK_GOAL','ISO9241-EFFECTIVENESS'],
 ['analyze_error_recovery','REC-001','ERROR_REJECTION_RECOVERY','WCAG-3.3.1'],
 ['open_walkthrough',null,'WALKTHROUGH_GOAL','ISO9241-EFFECTIVENESS'],
 ['analyze_page',null,'IMAGES_ALT_PRESENT','WCAG-1.1.1'],
 ['analyze_keyboard',null,'KEYBOARD_ACTIVATION','WCAG-2.1.1']
];
function fixture([tool,operationId,oracleId,criterionId]){
 const operation=bindOperation({tool,device,operationId},version), executionMode=tool==='open_walkthrough'?'AI_ASSISTED':'AUTOMATED',criterionIds=[criterionId],acceptanceConditions=['Condición técnica redactada por el agente.'];
 const oracleContract=buildOracleContract({oracleId,operation,executionMode,criterionIds,acceptanceConditions});
 return {id:'ACC-001',mandatory:true,criterionIds,executionMode,expectedResult:'Redacción alternativa del resultado esperado.',testData:{operation,device,requirementAnalysis:{acceptanceConditions},oracleContract}};
}
function binding(c){return bindAutomated({productVersion:version},c,{[c.testData.operation.tool]:()=>{}});}
for(const spec of specs)test(`Contrato explícito reconoce ${spec[0]} sin coincidencia textual`,()=>{
 const c=fixture(spec);assert.equal(matchesStructuredOracle(c,spec[2]),true);
 assert.equal(spec[0]==='open_walkthrough'?hasWalkthroughOracle(c):spec[0]==='analyze_keyboard'?hasKnownOracle(c):hasAutomatedOracle(c,binding(c)),true);
 c.expectedResult='Otra redacción';assert.equal(matchesStructuredOracle(c,spec[2]),true);
});
test('Catálogo entrega copias y conserva seis identificadores',()=>{const list=getOracleCatalog();assert.equal(list.length,6);list[0].conditions.violationRules=12;assert.equal(getOracleCatalog()[0].conditions.violationRules,0);});
test('Rechaza IDs, modalidad, criterio y operación incompatibles',()=>{const c=fixture(specs[2]),args={oracleId:c.testData.oracleContract.oracleId,operation:c.testData.operation,executionMode:c.executionMode,criterionIds:c.criterionIds,acceptanceConditions:['Una condición']};for(const change of [{oracleId:'inventado'},{oracleId:'IMAGES_ALT_PRESENT'},{executionMode:'AI_ASSISTED'},{criterionIds:['ISO9241-EFFICIENCY']},{operation:{...args.operation,args:{taskIds:['USA-999']}}},{acceptanceConditions:['Una','Otra']}])assert.throws(()=>buildOracleContract({...args,...change}));});
test('Contrato alterado, nulo o con versión desconocida no activa un fallback textual',()=>{const c=fixture(specs[0]);c.expectedResult='El escaneo automatizado del estado evaluado no devuelve reglas con infracciones.';c.testData.requirementAnalysis.acceptanceConditions=[c.expectedResult];const b=binding(c);for(const value of [null,{...c.testData.oracleContract,contractVersion:2},{...c.testData.oracleContract,conditions:{violationRules:1}}]){c.testData.oracleContract=value;assert.equal(hasAutomatedOracle(c,b),false);}});
test('Contrato de lote no se reutiliza para otro escenario',()=>{const c=fixture(specs[1]);c.testData.operation.args.scenarios=['INITIAL'];assert.equal(hasAutomatedOracle(c,binding(c)),false);});
test('El escaneo estructurado conserva FAILED, PASSED, INCONCLUSIVE y ERROR',()=>{const c=fixture(specs[0]),b=binding(c),report={status:'SCANNED',scanAttempted:true,summary:{categories:{violations:{ruleCount:1,nodeOccurrences:1}}},rawResults:{violations:[{nodes:[{}]}]}};assert.equal(automatedVerdict(c,b,{report}).status,'FAILED');report.summary.categories.violations.ruleCount=0;assert.equal(automatedVerdict(c,b,{report}).status,'INCONCLUSIVE');report.rawResults.violations=[];report.summary.categories.violations.nodeOccurrences=0;assert.equal(automatedVerdict(c,b,{report}).status,'PASSED');report.status='ERROR';assert.equal(automatedVerdict(c,b,{report}).status,'ERROR');});
test('Tarea y recuperación usan métricas, no texto generado',()=>{const c=fixture(specs[2]),b=binding(c),stored={report:{status:'EXECUTED'},record:{status:'PASSED',metrics:{goalAchieved:true,plannedActions:1}},row:{status:'PASSED',attempted:1,completed:1}};assert.equal(automatedVerdict(c,b,stored).status,'PASSED');stored.row.completed=0;assert.equal(automatedVerdict(c,b,stored).status,'INCONCLUSIVE');const r=fixture(specs[3]);assert.equal(automatedVerdict(r,binding(r),{report:{status:'EXECUTED'},record:{status:'RECOVERED'},row:{rejectionVerified:true,recoveryVerified:true}}).status,'PASSED');});
test('Teclado exige ambas activaciones aun con contrato estructurado',()=>{const c=fixture(specs[6]),args=c.testData.operation.args;assert.equal(keyboardVerdict(c,keyboardReport(args)).status,'PASSED');assert.equal(keyboardVerdict(c,keyboardReport(args,{after:'0',activationStatus:'FAILED'})).status,'FAILED');assert.equal(keyboardVerdict(c,keyboardReport(args,{before:'1'})).status,'INCONCLUSIVE');});
test('Recorrido conserva veredicto independiente e historial incompleto',()=>{const c=fixture(specs[4]),report={goalId:'GOAL-CART-001',goalVerification:{status:'VERIFIED',goalVerified:true,initial:{cartCount:0},final:{cartCount:1,expectedProductPresent:true}},history:[]};assert.equal(walkthroughVerdict(c,{report,completed:1}).status,'PASSED');report.history=[{event:'INTERACTION',observation:null}];assert.equal(walkthroughVerdict(c,{report,completed:1}).status,'INCONCLUSIVE');});
const original=JSON.parse(await readFile(new URL('../fixtures/phase12-plan.json',import.meta.url),'utf8'));
test('Hash incluye contrato y planes históricos no reciben valores por defecto',()=>{const legacy=structuredClone(original),h=hashObject(legacy);const c=legacy.testCases[0];c.testData.oracleContract=fixture(specs[6]).testData.oracleContract;assert.notEqual(hashObject(legacy),h);delete c.testData.oracleContract;assert.equal(hashObject(legacy),h);});
test('Inicio estructurado rechaza contrato alterado, caso sin contrato o runner ausente antes de crear corrida',async()=>{const plan=structuredClone(original);for(const c of plan.testCases)c.testData.oracleContract=fixture(specs[6]).testData.oracleContract;let starts=0;const deps={loadPlan:async()=>({plan,planHash:'hash'}),loadApproval:async()=>({planHash:'hash'}),verifyApproval:async()=>({plan,planHash:'hash'}),startExecution:async()=>{starts++;return {planHash:'hash',results:[],evidences:[]};},runKeyboard:()=>{}};const run=createPlanExecution(deps);assert.ok((await run.getPlan({planId:plan.id})).cases.every(c=>c.oracleRegistered));await run.start({planId:plan.id,planHash:'hash'});assert.equal(starts,1);const contract=plan.testCases[0].testData.oracleContract;plan.testCases[0].testData.oracleContract={...contract,contractVersion:2};await assert.rejects(run.start({planId:plan.id,planHash:'hash'}),/contrato de oráculo/);delete plan.testCases[0].testData.oracleContract;await assert.rejects(run.start({planId:plan.id,planHash:'hash'}),/contrato de oráculo/);plan.testCases[0].testData.oracleContract=contract;await assert.rejects(createPlanExecution({...deps,runKeyboard:undefined}).start({planId:plan.id,planHash:'hash'}),/contrato de oráculo/);assert.equal(starts,1);});
// Reproduce los cinco tipos de operación de la fase 12E sin depender de frases históricas.
test('Diseña un plan de cinco casos con oráculos estructurados y trazabilidad',()=>{
 const selected=specs.slice(0,5),requirements=selected.map((s,i)=>({id:`REQ-${301+i}`,title:`Requisito ${i}`,description:'Condición técnica del laboratorio',priority:'HIGH',mandatory:true,source:'USER',sourceReference:'Fixture de prueba'}));
 const packet=preparePacket({system:{target:'UXA_STORE',name:'UXA Store',description:'Laboratorio',versions:[version],devices:[device],scope:'Cinco operaciones'},requirements});
 const analysis={packetInvocationId:packet.invocationId,evaluations:selected.map((s,i)=>({requirementId:requirements[i].id,disposition:'READY_FOR_DESIGN',risk:'Riesgo técnico',proposedPriority:'HIGH',acceptanceConditions:[`Condición de aceptación ${i}`],links:[{criterionId:s[3],mode:s[0]==='open_walkthrough'?'AI_ASSISTED':'AUTOMATED',toolNames:[s[0]],requiredEvidence:['Informe original'],limitations:['Alcance parcial']}]}))};
 const aid='14f853ed-208b-4c0c-8f42-104dec5275dd',view=designView(packet,analysis,version,aid);
 const proposal={version,analysisHash:view.analysisHash,name:'Plan estructurado',description:'Prueba',objective:'Evaluar',gaps:[],exitCriteria:{minimumExecutionRate:100,minimumPassRate:100,noOpenCriticalDefects:true,mandatoryHighPriorityMustPass:true},cases:selected.map((s,i)=>({id:`${s[3].startsWith('WCAG')?'ACC':'USA'}-${301+i}`,requirementId:requirements[i].id,criterionId:s[3],device,tool:s[0],operationId:s[1],oracleId:s[2],title:'Caso',objective:'Evaluar',preconditions:[],steps:[{order:1,action:'Ejecutar',expectedResult:'Observar'}],expectedResult:`Redacción natural ${i}`,acceptanceIndices:[0],limitation:'No certifica conformidad'}))};
 const input={packet,analysis,analysisInvocationId:aid,proposal,planId:'PLAN-301'};const plan=buildPlan(input);assert.equal(plan.testCases.length,5);assert.deepEqual(plan.requirements,requirements);assert.ok(plan.testCases.every(c=>matchesStructuredOracle(c,c.testData.oracleContract.oracleId)));assert.equal(plan.exitCriteria.requireEvidence,true);delete proposal.cases[0].oracleId;assert.throws(()=>buildPlan(input),/Todos los casos/);
});
