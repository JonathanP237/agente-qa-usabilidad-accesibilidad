import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { createStateAnalysisRunner } from '../../core/browser/state-analysis-runner.js';
import { scanPageState } from '../../core/browser/state-scanner.js';
import { collectNodeEvidence } from '../../core/browser/node-evidence-collector.js';
import { consolidateFindings } from '../../core/analysis/finding-consolidator.js';
import { createConsolidationTools } from '../../core/analysis/consolidation-runner.js';
import { writeJsonAtomic } from '../../core/storage/json-storage.js';
import { requireDirectory, readRegularJson } from '../../core/storage/execution-paths.js';

const html=`<!doctype html><html lang="es"><head><title>Laboratorio</title></head><body><main><h1>Productos</h1><label for="search">Buscar productos</label><input id="search"><p id="search-status"></p><div id="cart-count">0</div><article class="product" data-id="keyboard"><img width="40" height="40" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"><p>Teclado</p></article><article class="product" data-id="mouse">Ratón</article><article class="product" data-id="headphones">Audífonos</article></main><script>document.querySelector('#search').addEventListener('input',e=>{const q=e.target.value;for(const a of document.querySelectorAll('.product'))a.hidden=!!q&&!a.textContent.includes(q);document.querySelector('#search-status').textContent=[...document.querySelectorAll('.product')].every(a=>a.hidden)?'No se encontraron productos':'';});</script></body></html>`;

test('Ejecuta axe-core en estados reales de una página controlada y consolida informes persistidos',async t=>{
    const reportsRoot=await mkdtemp(join(tmpdir(),'uxa-integration-states-'));t.after(()=>rm(reportsRoot,{recursive:true,force:true}));
    const launch=async options=>{const browser=await chromium.launch(options);return {version:()=>browser.version(),close:()=>browser.close(),async newContext(options){const context=await browser.newContext(options);try{await context.route('http://127.0.0.1:3000/v2/',route=>route.fulfill({status:200,contentType:'text/html',body:html}));return context;}catch(e){await context.close();throw e;}}};};
    const run=createStateAnalysisRunner({launch,scanPageState,collectNodeEvidence,writeJsonAtomic,reportsRoot});
    const batch=await run({versions:['1.0.1'],devices:['desktop'],scenarios:['INITIAL','EMPTY_SEARCH'],collectEvidence:true});
    assert.equal(batch.status,'SCANNED',JSON.stringify(batch));assert.equal(batch.completedScans,2);
    const dir=dirname(batch.reportPath),reports=await Promise.all(batch.summary.map(row=>readRegularJson(join(dir,row.report))));
    assert.equal(reports[0].observedState.visibleProducts,3);assert.equal(reports[1].observedState.visibleProducts,0);
    assert.ok(reports[0].rawResults.violations.some(r=>r.id==='image-alt'));assert.ok(!reports[1].rawResults.violations.some(r=>r.id==='image-alt'));
    for(const report of reports){assert.equal(report.pageEvidence.status,'CAPTURED');const png=await readFile(join(dir,report.screenshot));assert.equal(png.subarray(1,4).toString(),'PNG');}
    const tools=createConsolidationTools({consolidateFindings,writeJsonAtomic,requireDirectory,readRegularJson,reportsRoot});
    const result=await tools.consolidate({sourceInvocationId:batch.invocationId,sourceKind:'mcp'});
    assert.equal(result.status,'CONSOLIDATED',JSON.stringify(result));assert.equal(result.coverage.completedScans,2);assert.equal(result.scanSource,'MCP_TOOL');
    const stored=await readRegularJson(result.reportPath);const group=stored.findings.find(g=>g.ruleId==='image-alt'&&g.category==='violations');assert.ok(group);assert.equal(group.occurrenceCount,1);
    const detail=await tools.details({invocationId:result.invocationId,findingId:group.id});assert.equal(detail.status,'FOUND');assert.equal(detail.observations[0].scenarioId,'INITIAL');
});
