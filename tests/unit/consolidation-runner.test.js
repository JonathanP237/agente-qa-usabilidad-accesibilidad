import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, lstat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConsolidationTools } from '../../core/analysis/consolidation-runner.js';
import { consolidateFindings } from '../../core/analysis/finding-consolidator.js';

const id = 'b03c5756-bb9e-4a68-8287-07b05b5e11b4';
const url = 'http://127.0.0.1:3000/v2/';
const write = (path, value) => writeFile(path, JSON.stringify(value), 'utf8');
async function fixture(t, overrides = {}) {
    const root = await mkdtemp(join(tmpdir(), 'uxa-consolidation-'));
    t.after(()=>rm(root,{recursive:true,force:true}));
    const dir = join(root,'accessibility-states',id);
    await mkdir(dir,{recursive:true});
    const row = scenario => ({version:'1.0.1',device:'desktop',scenario,status:'SCANNED',report:`1.0.1-desktop-${scenario}.json`,violationRules:1,violationNodes:1,incompleteRules:1});
    const rows = [row('INITIAL'),row('CART')];
    const makeRule = (name, target) => ({id:name, tags:['wcag253'], nodes:[{target:[target],html:'<button>Agregar</button>',impact:'serious',failureSummary:'Texto no incluido'}]});
    const makeScan = r => ({invocationId:id,version:r.version,device:r.device,scenarioId:r.scenario,targetUrl:url,status:r.status,engine:{version:'4.14.1'},screenshot:`${r.scenario}.png`,rawResults:{violations:[makeRule('label-content-name-mismatch','button')],incomplete:[makeRule('review-test','input')]},nodeEvidence:{records:[{category:'violations',ruleId:'label-content-name-mismatch',ruleIndex:0,nodeIndex:0,status:'CAPTURED',screenshot:'nodes/test.png'}]}});
    const manifest = {invocationId:id,plannedScans:2,completedScans:2,errorOperations:0,summary:rows};
    for(const r of rows) await write(join(dir,r.report),makeScan(r));
    await write(join(dir,'summary.json'),manifest);
    const deps = { reportsRoot:root, consolidateFindings, writeJsonAtomic:write,
        requireDirectory:async p=>{ const s=await lstat(p); if(!s.isDirectory()||s.isSymbolicLink()) throw Error('Directorio no permitido'); return p; },
        readRegularJson:async p=>JSON.parse(await readFile(p,'utf8')), ...overrides };
    return { root,dir,rows,manifest,makeScan,...createConsolidationTools(deps) };
}
test('Consolida ocurrencias reales del consolidador y conserva su procedencia',async t=>{
    const f=await fixture(t); const r=await f.consolidate({sourceInvocationId:id});
    assert.equal(r.status,'CONSOLIDATED'); assert.equal(r.totalGroups,2); assert.equal(r.summary[0].violationNodeOccurrences,2); assert.equal(r.summary[0].groupedViolations,1); assert.equal(r.summary[0].groupedReviews,1); assert.equal(r.scanSource,'LEGACY_SCRIPT_DIRECTORY');
    const stored=JSON.parse(await readFile(r.reportPath,'utf8')); assert.equal(stored.findings.length,2); assert.equal(stored.sourceInvocationId,id);
});
test('Pagina grupos y observaciones sin perder referencias',async t=>{
    const f=await fixture(t); const r=await f.consolidate({sourceInvocationId:id}); const a=await f.details({invocationId:r.invocationId,limit:1});
    assert.equal(a.mode,'GROUPS'); assert.equal(a.pagination.nextOffset,1); const group=a.groups[0];
    const b=await f.details({invocationId:r.invocationId,findingId:group.findingId,limit:1}); assert.equal(b.mode,'OBSERVATIONS'); assert.equal(b.pagination.total,2); assert.equal(b.observations[0].nodeEvidence.status,'CAPTURED'); assert.equal(b.observations[0].nodeEvidence.existenceVerified,false);
    const c=await f.details({invocationId:r.invocationId,findingId:group.findingId,offset:1,limit:1}); assert.notEqual(c.observations[0].scenarioId,b.observations[0].scenarioId); assert.equal(c.pagination.hasMore,false);
});
test('Rechaza identificadores y paginación inválidos',async t=>{
    const f=await fixture(t); assert.equal((await f.consolidate({sourceInvocationId:'../x'})).error.code,'INVALID_ARGUMENT'); assert.equal((await f.details({invocationId:id,limit:6})).error.code,'INVALID_ARGUMENT');
});
test('Rechaza nombres de archivos y operaciones duplicadas',async t=>{
    const f=await fixture(t); f.manifest.summary[0].report='../outside.json'; await write(join(f.dir,'summary.json'),f.manifest); assert.equal((await f.consolidate({sourceInvocationId:id})).error.code,'INVALID_REPORT');
    f.manifest.summary=[f.rows[1],f.rows[1]]; await write(join(f.dir,'summary.json'),f.manifest); assert.equal((await f.consolidate({sourceInvocationId:id})).error.code,'INVALID_REPORT');
});
test('Rechaza metadatos, métricas y cobertura inconsistentes',async t=>{
    const f=await fixture(t); const r=f.rows[0]; await write(join(f.dir,r.report),{...f.makeScan(r),targetUrl:'http://example.org/'}); assert.equal((await f.consolidate({sourceInvocationId:id})).error.code,'INVALID_REPORT');
    await write(join(f.dir,r.report),f.makeScan(r)); r.violationNodes=2; await write(join(f.dir,'summary.json'),f.manifest); assert.equal((await f.consolidate({sourceInvocationId:id})).error.code,'INVALID_REPORT');
    r.violationNodes=1; f.manifest.completedScans=1; await write(join(f.dir,'summary.json'),f.manifest); assert.equal((await f.consolidate({sourceInvocationId:id})).error.code,'INVALID_REPORT');
});
test('Conserva errores y operaciones no procesadas como cobertura parcial',async t=>{
    const f=await fixture(t); const r=f.rows[1]; r.status='ERROR'; f.manifest.plannedScans=3; f.manifest.completedScans=1; f.manifest.errorOperations=1; await write(join(f.dir,r.report),{...f.makeScan(r),error:'fallo'}); await write(join(f.dir,'summary.json'),f.manifest);
    const result=await f.consolidate({sourceInvocationId:id}); assert.equal(result.status,'PARTIAL'); assert.deepEqual(result.coverage,{plannedScans:3,completedScans:1,errorOperations:1,notProcessedOperations:1}); assert.equal(result.summary[0].violationNodeOccurrences,1);
});
test('No inventa rutas ante fallos de persistencia',async t=>{
    const f=await fixture(t,{writeJsonAtomic:async()=>{throw Error('disco');}}); const r=await f.consolidate({sourceInvocationId:id}); assert.equal(r.error.code,'PERSISTENCE_ERROR'); assert.equal(r.reportPath,null);
});
test('Diferencia informes y hallazgos inexistentes y JSON corrupto',async t=>{
    const f=await fixture(t); assert.equal((await f.details({invocationId:id})).error.code,'REPORT_NOT_FOUND'); const r=await f.consolidate({sourceInvocationId:id}); assert.equal((await f.details({invocationId:r.invocationId,findingId:'0'.repeat(64)})).error.code,'FINDING_NOT_FOUND'); await writeFile(r.reportPath,'{'); assert.equal((await f.details({invocationId:r.invocationId})).error.code,'INVALID_REPORT');
});
test('Rechaza enlaces simbólicos a informes',async t=>{
    const f=await fixture(t); const p=join(f.dir,f.rows[0].report), outside=join(f.root,'external.json'); await write(outside,f.makeScan(f.rows[0])); await rm(p); try{await symlink(outside,p);}catch(e){if(['EPERM','EACCES','ENOSYS'].includes(e.code)){t.skip('Sin permisos para crear enlace');return;}throw e;} assert.equal((await f.consolidate({sourceInvocationId:id})).error.code,'UNSAFE_REPORT');
});
test('Limita el HTML y conserva el selector original',async t=>{
    const f=await fixture(t); const r=f.rows[0]; const s=f.makeScan(r); s.rawResults.violations[0].nodes[0].html='x'.repeat(2000); await write(join(f.dir,r.report),s); const c=await f.consolidate({sourceInvocationId:id}); const g=(await f.details({invocationId:c.invocationId})).groups[0]; const d=await f.details({invocationId:c.invocationId,findingId:g.findingId}); assert.equal(d.observations[0].html.length,1000); assert.equal(d.observations[0].htmlTruncated,true); assert.deepEqual(d.observations[0].target,['button']);
});
test('Consolida una corrida MCP sin confundirla con los informes convencionales',async t=>{
    const f=await fixture(t);const dir=join(f.root,'mcp-accessibility-states',id);await mkdir(dir,{recursive:true});
    const manifest={...f.manifest,source:'MCP_TOOL',type:'ACCESSIBILITY_STATE_SCAN_BATCH',scope:{versions:['1.0.1'],devices:['desktop'],scenarios:['INITIAL','CART']}};
    for(const row of f.rows)await write(join(dir,row.report),{...f.makeScan(row),source:'MCP_TOOL'});
    await write(join(dir,'summary.json'),manifest);const r=await f.consolidate({sourceInvocationId:id,sourceKind:'mcp'});assert.equal(r.status,'CONSOLIDATED');assert.equal(r.scanSource,'MCP_TOOL');assert.equal((await f.details({invocationId:r.invocationId})).scanSource,'MCP_TOOL');
    manifest.scope.scenarios=['INITIAL','SEARCH'];await write(join(dir,'summary.json'),manifest);assert.equal((await f.consolidate({sourceInvocationId:id,sourceKind:'mcp'})).error.code,'INVALID_REPORT');
});
