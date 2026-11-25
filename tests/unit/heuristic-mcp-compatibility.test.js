import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHeuristicMcpInput as normalize } from '../../core/usability/heuristic-mcp-compatibility.js';
const input = (item) => ({executionId:'run', testCaseId:'ACC-304', packetHash:'hash', review:{sourceInvocationId:'source', evaluations:[{id:'1.0.1:H02',rationale:'Alcance limitado.',...item}]}});
const itemOf = x => x.review.evaluations[0];
test('Normaliza omisión exclusivamente para evidencia insuficiente sin mutar entrada',()=>{
 const original=input({status:'INSUFFICIENT_EVIDENCE'}), snapshot=structuredClone(original), result=normalize(original);
 assert.deepEqual(itemOf(result).evidenceIds,[]);assert.deepEqual(original,snapshot);
 assert.equal(result.executionId,original.executionId);assert.equal(result.packetHash,original.packetHash);assert.equal(result.review.sourceInvocationId,'source');
});
test('Conserva arreglo vacío explícito para evidencia insuficiente',()=>{
 const original=input({status:'INSUFFICIENT_EVIDENCE',evidenceIds:[]});assert.deepEqual(normalize(original),original);
});
for(const status of ['NO_ISSUE_OBSERVED','POTENTIAL_ISSUE']){
 test(`Rechaza evidencia omitida o vacía para ${status}`,()=>{
  assert.throws(()=>normalize(input({status})),/sin evidencia/);
  assert.throws(()=>normalize(input({status,evidenceIds:[]})),/sin evidencia/);
 });
}
test('Rechaza null, undefined explícito y tipos incorrectos',()=>{
 for(const evidenceIds of [null,undefined,'REC-001',{},3])assert.throws(()=>normalize(input({status:'INSUFFICIENT_EVIDENCE',evidenceIds})),/arreglo/);
});
test('Conserva referencias y no encubre duplicados ni referencias inventadas',()=>{
 const evidenceIds=['REAL','REAL','INVENTADA'];const original=input({status:'POTENTIAL_ISSUE',evidenceIds,recommendation:'Revisar.'});const result=normalize(original);
 assert.deepEqual(result,original);assert.notEqual(itemOf(result).evidenceIds,evidenceIds);
});
test('No normaliza ausencia para estados desconocidos ni propuestas mal formadas',()=>{
 assert.throws(()=>normalize(input({status:'OTHER'})),/sin evidencia/);assert.throws(()=>normalize({review:{}}),/inválida/);assert.throws(()=>normalize({review:{evaluations:[null]}}),/inválida/);
});
