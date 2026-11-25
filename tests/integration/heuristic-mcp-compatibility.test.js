import test from 'node:test';
import assert from 'node:assert/strict';
import * as z from 'zod/v4';
import { registerExecutionAnalysisTools } from '../../mcp-server/tools/execution-analysis-tools.js';
import { registerUsabilityTools } from '../../mcp-server/tools/usability-tools.js';
import { normalizeHeuristicMcpInput } from '../../core/usability/heuristic-mcp-compatibility.js';
const id='523085f0-4784-4dc8-9c76-641fb6f47c0e';
for(const [name,register,outer] of [
 ['validate_execution_heuristic_review',registerExecutionAnalysisTools,{executionId:id,testCaseId:'ACC-304',packetHash:'a'.repeat(64)}],
 ['validate_heuristic_review',registerUsabilityTools,{packetInvocationId:id}]
]){
 test(`${name}: publica evidenceIds opcional sin relajar tipos ni campos`,async()=>{
  const tools=new Map();register({registerTool:(n,config,handler)=>tools.set(n,{config,handler})});
  const schema=tools.get(name).config.inputSchema;
  const item=z.toJSONSchema(schema,{io:'input'}).properties.review.properties.evaluations.items;
  assert.ok(!item.required.includes('evidenceIds'));assert.ok(item.required.includes('status'));
  const base={...outer,review:{sourceInvocationId:id,evaluations:[{id:'1.0.1:H02',status:'INSUFFICIENT_EVIDENCE',rationale:'Sin evidencia pertinente.'}]}};
  assert.deepEqual(normalizeHeuristicMcpInput(schema.parse(base)).review.evaluations[0].evidenceIds,[]);
  for(const evidenceIds of [null,'incorrecto',Array(9).fill('x')]){const x=structuredClone(base);x.review.evaluations[0].evidenceIds=evidenceIds;assert.equal(schema.safeParse(x).success,false);}
  const x=structuredClone(base);x.review.evaluations[0].extra=true;assert.equal(schema.safeParse(x).success,false);
  const invalid=structuredClone(base);invalid.review.evaluations[0].status='NO_ISSUE_OBSERVED';const reply=await tools.get(name).handler(schema.parse(invalid));assert.equal(reply.isError,true);assert.match(JSON.parse(reply.content[0].text).error,/sin evidencia/);
 });
}
