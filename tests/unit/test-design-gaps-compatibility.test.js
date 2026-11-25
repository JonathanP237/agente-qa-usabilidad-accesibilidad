import test from 'node:test';
import assert from 'node:assert/strict';
import * as z from 'zod/v4';
import {SaveTestPlanSchema,SaveTestPlanMcpSchema,normalizeTestDesignMcpInput} from '../../core/planning/test-design-schema.js';
import {preparePacket} from '../../core/requirements/requirements-analysis.js';
import {designView,buildPlan} from '../../core/planning/test-design.js';
import {registerTestDesignTools} from '../../mcp-server/tools/test-design-tools.js';
const aid='14f853ed-208b-4c0c-8f42-104dec5275dd';
function fixture(){
 const packet=preparePacket({system:{target:'WEB',name:'Portal Horizonte',description:'Portal local',versions:['2.0.0'],devices:['desktop','mobile'],scope:'Página inicial',baseUrl:'http://127.0.0.1:8080/'},requirements:[{id:'REQ-001',title:'Escaneo inicial',description:'Cero reglas con infracciones',source:'USER',sourceReference:'Cliente',priority:'HIGH',mandatory:true}]});
 const analysis={packetInvocationId:packet.invocationId,evaluations:[{requirementId:'REQ-001',kind:'NON_FUNCTIONAL',verifiability:'VERIFIABLE',disposition:'READY_FOR_DESIGN',rationale:'Observable',risk:'Infracciones',proposedPriority:'HIGH',acceptanceConditions:['Cero reglas con infracciones.'],questions:[],links:[{criterionId:'WCAG-1.4.3',rationale:'Referencia parcial',mode:'AUTOMATED',toolNames:['scan_accessibility'],proposedMethod:'Escaneo',requiredEvidence:['JSON'],limitations:['No certifica WCAG']}]}]};
 const proposal={version:'2.0.0',analysisHash:designView(packet,analysis,'2.0.0',aid).analysisHash,name:'Plan WEB',description:'Pruebas iniciales',objective:'Escanear',cases:['desktop','mobile'].map((device,i)=>({id:`ACC-00${i+1}`,requirementId:'REQ-001',criterionId:'WCAG-1.4.3',device,tool:'scan_accessibility',operationId:null,oracleId:'ACCESSIBILITY_ZERO_VIOLATIONS',title:'Escaneo',objective:'Escanear',preconditions:[],steps:[{order:1,action:'Escanear',expectedResult:'Sin infracciones'}],expectedResult:'Sin infracciones',acceptanceIndices:[0],limitation:'No certifica WCAG'})),exitCriteria:{minimumExecutionRate:100,minimumPassRate:100,noOpenCriticalDefects:true,mandatoryHighPriorityMustPass:true}};
 return {packet,analysis,args:{packetInvocationId:packet.invocationId,analysisInvocationId:aid,proposal}};
}
function build(f){const n=normalizeTestDesignMcpInput(f.args);return buildPlan({packet:f.packet,analysis:f.analysis,analysisInvocationId:aid,proposal:n.proposal,planId:'PLAN-001'});}
test('MCP anuncia gaps opcional y el esquema interno lo exige',()=>{
 const f=fixture();const registered=new Map();registerTestDesignTools({registerTool:(name,config)=>registered.set(name,config)});
 const json=z.toJSONSchema(registered.get('save_test_plan').inputSchema,{io:'input'});
 assert.ok(!json.properties.proposal.required.includes('gaps'));
 assert.equal(SaveTestPlanMcpSchema.safeParse(f.args).success,true);
 assert.equal(SaveTestPlanSchema.safeParse(f.args).success,false);
});
test('Normaliza ausencia y arreglo vacío sin mutar entrada; permite cobertura completa',()=>{
 const f=fixture();assert.deepEqual(normalizeTestDesignMcpInput(f.args).proposal.gaps,[]);assert.ok(!Object.hasOwn(f.args.proposal,'gaps'));
 assert.equal(build(f).testCases.length,2);f.args.proposal.gaps=[];assert.deepEqual(normalizeTestDesignMcpInput(f.args).proposal.gaps,[]);
});
test('Rechaza tipos inválidos y propiedades adicionales',()=>{
 const f=fixture();for(const value of [null,undefined,'',{},[{}]]){f.args.proposal.gaps=value;assert.throws(()=>normalizeTestDesignMcpInput(f.args));}
 f.args.proposal.gaps=[];f.args.proposal.extra=true;assert.throws(()=>normalizeTestDesignMcpInput(f.args));
});
test('Omisión no oculta combinaciones sin caso; brecha válida se conserva',()=>{
 const f=fixture();f.args.proposal.cases.pop();assert.throws(()=>build(f),/Cobertura sin caso ni brecha/);
 const gap={requirementId:'REQ-001',criterionId:'WCAG-1.4.3',device:'mobile',reason:'Pendiente'};f.args.proposal.gaps=[gap];assert.deepEqual(normalizeTestDesignMcpInput(f.args).proposal.gaps,[gap]);assert.ok(build(f).scope.limitations.some(x=>x.includes('SIN CASO')));
});
test('Rechaza brechas ficticias y brechas que coinciden con casos',()=>{
 const f=fixture();const g={requirementId:'REQ-001',criterionId:'N/A',device:'desktop',reason:'Pendiente'};f.args.proposal.gaps=[g];assert.throws(()=>build(f),/Brecha fuera del análisis/);g.criterionId='WCAG-1.4.3';assert.throws(()=>build(f),/coincidir/);
});
