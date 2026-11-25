import test from 'node:test';
import assert from 'node:assert/strict';
import * as z from 'zod/v4';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RequirementsInputSchema, RequirementsAnalysisSchema, ValidateRequirementsInputSchema, ValidateRequirementsMcpInputSchema, normalizeRequirementsMcpInput } from '../../core/requirements/requirements-schema.js';
import { preparePacket, validateAnalysis, createRequirementsRunner } from '../../core/requirements/requirements-analysis.js';
import { QualityCriterionSchema } from '../../core/schemas/quality-criterion.js';
import { writeJsonAtomic } from '../../core/storage/json-storage.js';

const input = () => ({system:{target:'UXA_STORE',name:'UXA Store',description:'Laboratorio',versions:['1.0.1'],devices:['desktop'],scope:'Carrito'},requirements:[{id:'REQ-001',title:'Teclado',description:'Agregar teclado mediante teclado.',source:'USER',sourceReference:'Prueba de regresión',priority:'HIGH',mandatory:true}]});
const argsFor = p => ({packetInvocationId:p.invocationId,analysis:{packetInvocationId:p.invocationId,evaluations:[{requirementId:'REQ-001',kind:'MIXED',verifiability:'VERIFIABLE',disposition:'READY_FOR_DESIGN',rationale:'Objetivo observable',risk:'Exclusión',proposedPriority:'HIGH',acceptanceConditions:['Contador igual a uno'],questions:[],links:[{criterionId:'WCAG-2.1.1',rationale:'Operación por teclado',mode:'AUTOMATED',toolNames:['analyze_keyboard'],proposedMethod:'Tab y Enter',requiredEvidence:['Traza'],limitations:['Solo teclado mecánico']}]}]}});
function fixture() {
    const packet = preparePacket(RequirementsInputSchema.parse(input()));
    const args = argsFor(packet);
    return {packet,args,evaluation:args.analysis.evaluations[0]};
}
const validate = ({packet,args}) => validateAnalysis(packet,normalizeRequirementsMcpInput(args).analysis);

test('El JSON Schema de entrada MCP anuncia questions como opcional',()=>{
    const schema=z.toJSONSchema(ValidateRequirementsMcpInputSchema,{io:'input'});
    const evaluation=schema.properties.analysis.properties.evaluations.items;
    assert.ok(evaluation.properties.questions);
    assert.ok(!evaluation.required.includes('questions'));
    assert.ok(evaluation.required.includes('acceptanceConditions'));
});
test('Normaliza ausencia de questions para READY_FOR_DESIGN sin mutar la solicitud',()=>{
    const f=fixture(); delete f.evaluation.questions;
    assert.deepEqual(normalizeRequirementsMcpInput(f.args).analysis.evaluations[0].questions,[]);
    assert.equal(Object.hasOwn(f.evaluation,'questions'),false);
    assert.equal(validate(f).readyForDesign,1);
});
test('Conserva la semántica del arreglo explícitamente vacío',()=>{
    const f=fixture(); const expected=normalizeRequirementsMcpInput(f.args);
    delete f.evaluation.questions;
    assert.deepEqual(normalizeRequirementsMcpInput(f.args),expected);
});
test('El esquema interno continúa exigiendo questions',()=>{
    const f=fixture(); delete f.evaluation.questions;
    assert.equal(ValidateRequirementsInputSchema.safeParse(f.args).success,false);
    assert.equal(RequirementsAnalysisSchema.safeParse(f.args.analysis).success,false);
});
test('Rechaza questions omitido para las demás disposiciones',()=>{
    for(const disposition of ['NEEDS_CLARIFICATION','OUT_OF_SCOPE','NOT_EXECUTABLE']){
        const f=fixture(); f.evaluation.disposition=disposition; delete f.evaluation.questions;
        assert.throws(()=>normalizeRequirementsMcpInput(f.args));
    }
});
test('NEEDS_CLARIFICATION conserva preguntas válidas',()=>{
    const f=fixture(); Object.assign(f.evaluation,{disposition:'NEEDS_CLARIFICATION',verifiability:'AMBIGUOUS',questions:['¿Qué producto?']});
    assert.equal(validate(f).needsClarification,1);
});
test('NEEDS_CLARIFICATION sin preguntas sigue siendo rechazado',()=>{
    const f=fixture(); Object.assign(f.evaluation,{disposition:'NEEDS_CLARIFICATION',verifiability:'AMBIGUOUS'});
    assert.throws(()=>validate(f),/preguntas/);
});
test('READY_FOR_DESIGN rechaza una pregunta de relleno o bloqueante',()=>{
    const f=fixture(); f.evaluation.questions=['Sin preguntas'];
    assert.throws(()=>validate(f),/preguntas bloqueantes/);
});
test('Rechaza null, tipos incorrectos, texto vacío y exceso de preguntas',()=>{
    for(const questions of [null,'texto',{},[1],[' '],Array(6).fill('Pregunta')]){
        const f=fixture(); f.evaluation.questions=questions;
        assert.throws(()=>normalizeRequirementsMcpInput(f.args));
    }
});
test('No relaja condiciones, vínculos ni propiedades adicionales',()=>{
    for(const field of ['acceptanceConditions','links']){
        const f=fixture(); delete f.evaluation.questions; delete f.evaluation[field];
        assert.throws(()=>normalizeRequirementsMcpInput(f.args));
        f.evaluation[field]=[];
        assert.throws(()=>validate(f),/listo/);
    }
    const f=fixture(); f.evaluation.status='PASSED';
    assert.throws(()=>normalizeRequirementsMcpInput(f.args));
});
test('Persiste el análisis normalizado sin aprobar ni ejecutar el plan',async()=>{
    const root=await mkdtemp(join(tmpdir(),'uxa-mcp-questions-'));
    try {
        const runner=createRequirementsRunner({reportsRoot:root,writeJsonAtomic,parseInput:v=>RequirementsInputSchema.parse(v),parseAnalysis:v=>RequirementsAnalysisSchema.parse(v),parseCriterion:v=>QualityCriterionSchema.parse(v)});
        const p=await runner.prepare(input()); const args=argsFor(p); delete args.analysis.evaluations[0].questions;
        const result=await runner.validate(normalizeRequirementsMcpInput(args));
        assert.equal(result.status,'VALIDATED_STRUCTURE');
        assert.equal(result.planApproved,false); assert.equal(result.executionPerformed,false);
        const saved=JSON.parse(await readFile(result.reportPath,'utf8'));
        assert.deepEqual(saved.analysis.evaluations[0].questions,[]);
    } finally { await rm(root,{recursive:true,force:true}); }
});

function webExcluded(disposition='NOT_EXECUTABLE') {
    const raw=input();
    raw.system={target:'WEB',name:'Portal Horizonte',description:'Portal local',versions:['2.0.0'],devices:['desktop'],scope:'Página inicial',baseUrl:'http://127.0.0.1:8080/'};
    const packet=preparePacket(RequirementsInputSchema.parse(raw));
    const args=argsFor(packet), evaluation=args.analysis.evaluations[0];
    Object.assign(evaluation,{disposition,links:[]});
    return {packet,args,evaluation};
}
test('MCP anuncia links opcional, el contrato interno lo sigue exigiendo',()=>{
    const schema=z.toJSONSchema(ValidateRequirementsMcpInputSchema,{io:'input'});
    const e=schema.properties.analysis.properties.evaluations.items;
    assert.ok(e.properties.links); assert.ok(!e.required.includes('links'));
    const f=webExcluded(); delete f.evaluation.links;
    assert.equal(ValidateRequirementsInputSchema.safeParse(f.args).success,false);
    assert.equal(RequirementsAnalysisSchema.safeParse(f.args.analysis).success,false);
});
test('Normaliza links ausente solo para exclusiones sin mutar la entrada',()=>{
    for(const disposition of ['NOT_EXECUTABLE','OUT_OF_SCOPE']){
        const f=webExcluded(disposition), explicit=normalizeRequirementsMcpInput(f.args);
        delete f.evaluation.links;
        assert.deepEqual(normalizeRequirementsMcpInput(f.args),explicit);
        assert.equal(Object.hasOwn(f.evaluation,'links'),false);
        const result=validate(f);
        assert.equal(result.readyForDesign,0);
        assert.equal(result[disposition==='NOT_EXECUTABLE'?'notExecutable':'outOfScope'],1);
        assert.equal(result.executionPerformed,false);
    }
});
test('Rechaza links ausente en READY_FOR_DESIGN y NEEDS_CLARIFICATION',()=>{
    for(const disposition of ['READY_FOR_DESIGN','NEEDS_CLARIFICATION']){
        const f=webExcluded(disposition); delete f.evaluation.links;
        assert.throws(()=>normalizeRequirementsMcpInput(f.args));
    }
});
test('Valida links y distingue herramientas WEB de herramientas exclusivas del laboratorio',()=>{
    for(const links of [null,undefined,'texto',{},[{}]]){
        const f=webExcluded(); f.evaluation.links=links;
        assert.throws(()=>normalizeRequirementsMcpInput(f.args));
    }
    // Una herramienta generalizada no debe ejecutarse si el requisito está excluido.
    const excluded=webExcluded();
    excluded.evaluation.links=argsFor(excluded.packet).analysis.evaluations[0].links;
    assert.throws(()=>validate(excluded),/No proponer ejecución fuera de alcance o no ejecutable/);

    // analyze_keyboard ahora está disponible en WEB para planes declarativos.
    const ready=webExcluded('READY_FOR_DESIGN');
    ready.evaluation.links=argsFor(ready.packet).analysis.evaluations[0].links;
    assert.equal(validate(ready).readyForDesign,1);

    // El recorrido adaptativo todavía está restringido al laboratorio.
    const unsupported=webExcluded('READY_FOR_DESIGN');
    unsupported.evaluation.links=[{
        ...argsFor(unsupported.packet).analysis.evaluations[0].links[0],
        criterionId:'ISO9241-EFFECTIVENESS',mode:'AI_ASSISTED',
        toolNames:['open_walkthrough'],rationale:'Recorrido adaptativo',
        proposedMethod:'Observar e interactuar',limitations:['Solo laboratorio']
    }];
    assert.throws(()=>validate(unsupported),/Herramienta no disponible para WEB/);
});
test('Persiste links normalizado de WEB sin declarar ejecución ni aprobación',async()=>{
    const root=await mkdtemp(join(tmpdir(),'uxa-mcp-links-'));
    try {
        const f=webExcluded();
        const runner=createRequirementsRunner({reportsRoot:root,writeJsonAtomic,parseInput:v=>RequirementsInputSchema.parse(v),parseAnalysis:v=>RequirementsAnalysisSchema.parse(v),parseCriterion:v=>QualityCriterionSchema.parse(v)});
        const packet=await runner.prepare({system:f.packet.system,requirements:f.packet.requirements});
        const args=argsFor(packet); Object.assign(args.analysis.evaluations[0],{disposition:'NOT_EXECUTABLE'}); delete args.analysis.evaluations[0].links;
        const result=await runner.validate(normalizeRequirementsMcpInput(args));
        assert.equal(result.notExecutable,1); assert.equal(result.planApproved,false); assert.equal(result.executionPerformed,false);
        const saved=JSON.parse(await readFile(result.reportPath,'utf8'));
        assert.deepEqual(saved.analysis.evaluations[0].links,[]);
    } finally { await rm(root,{recursive:true,force:true}); }
});
