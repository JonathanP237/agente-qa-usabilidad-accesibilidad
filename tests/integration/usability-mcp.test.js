import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { chromium } from 'playwright';
import { writeJsonAtomic } from '../../core/storage/json-storage.js';
import { runUsabilityTask } from '../../core/usability/task-runner.js';
import { runErrorRecovery } from '../../core/usability/error-recovery-analyzer.js';
import { createUsabilityExecutionRunner } from '../../core/usability/usability-execution-runner.js';
import { createUsabilityReportRunner } from '../../core/usability/usability-report-runner.js';
// Página de prueba independiente, no pretende reproducir el diseño del SUT.
const html=`<!doctype html><html lang="es"><meta charset="utf-8"><body>
<label for="search">Buscar</label><input id="search">
<article class="product" data-id="headphones">Audífonos</article>
<article class="product" data-id="keyboard">Teclado mecánico<button data-add="keyboard">Agregar</button></article>
<article class="product" data-id="mouse">Ratón</article>
<div id="cart"><span id="cart-count">0</span><span id="cart-product"></span></div>
<label for="customer-name">Nombre</label><input id="customer-name" aria-describedby="name-error"><span id="name-error"></span>
<label for="customer-email">Correo</label><input id="customer-email" aria-describedby="email-error"><span id="email-error"></span>
<button id="submit-order">Confirmar</button><p id="order-status"></p>
<script>
const $=id=>document.getElementById(id);
$('search').oninput=()=>document.querySelectorAll('.product').forEach(el=>{el.hidden=!el.textContent.toLowerCase().includes($('search').value.toLowerCase());});
document.querySelector('[data-add="keyboard"]').onclick=()=>{$('cart-count').textContent='1';$('cart-product').textContent='Teclado mecánico';};
$('submit-order').onclick=()=>{const name=$('customer-name'),email=$('customer-email');const badName=!name.value.trim(),badEmail=!email.value.includes('@');$('name-error').textContent=badName?'Escribe un nombre':'';$('email-error').textContent=badEmail?'Escribe un correo válido':'';name.setAttribute('aria-invalid',String(badName));email.setAttribute('aria-invalid',String(badEmail));if(badName||badEmail){$('order-status').textContent='Revisa los campos que presentan errores.';return;}$('order-status').textContent='Compra simulada completada correctamente.';$('cart-count').textContent='0';$('cart-product').textContent='';name.value='';email.value='';};
</script></body></html>`;
async function fixture(t){const reportsRoot=await mkdtemp(join(tmpdir(),'uxa-usability-integration-'));t.after(()=>rm(reportsRoot,{recursive:true,force:true}));const launch=async opts=>{const b=await chromium.launch(opts);return {version:()=>b.version(),close:()=>b.close(),newContext:async opts=>{const c=await b.newContext(opts);try{await c.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:3000/')?route.fulfill({contentType:'text/html; charset=utf-8',body:html}):route.abort());return c;}catch(e){await c.close();throw e;}}};};return {run:createUsabilityExecutionRunner({launch,runUsabilityTask,runErrorRecovery,writeJsonAtomic,reportsRoot}),reports:createUsabilityReportRunner({writeJsonAtomic,reportsRoot})};}
const scope={versions:['1.0.1'],devices:['desktop'],headed:false,collectEvidence:true};
test('Ejecuta las tres tareas reales sobre HTML controlado y calcula métricas persistidas',async t=>{const f=await fixture(t);const r=await f.run('tasks',{...scope,taskIds:['USA-001','USA-002','USA-003']});assert.equal(r.status,'EXECUTED',JSON.stringify(r));assert.equal(r.totals.passed,3);const m=await f.reports.metrics({sourceInvocationId:r.invocationId});assert.equal(m.overall.efficiency.completedActions,6);assert.equal(m.overall.satisfaction.score,null);const manifest=JSON.parse(await readFile(r.reportPath,'utf8'));for(const row of manifest.summary){assert.ok(row.screenshot);const png=await readFile(join(dirname(r.reportPath),row.screenshot));assert.equal(png.subarray(1,4).toString(),'PNG');}});
test('Ejecuta los dos rechazos y recuperaciones reales y valida referencias heurísticas',async t=>{const f=await fixture(t);const r=await f.run('recovery',{...scope,scenarioIds:['REC-001','REC-002']});assert.equal(r.status,'EXECUTED',JSON.stringify(r));assert.equal(r.totals.recovered,2);const p=await f.reports.prepare({sourceInvocationId:r.invocationId});assert.equal(p.evidence.length,2);assert.equal(p.evaluations.length,10);for(const e of p.evidence){assert.equal(e.observations.errorAssociated,true);assert.equal(e.observations.validDataPreserved,true);assert.equal(e.observations.cartPreserved,true);}const review={sourceInvocationId:p.sourceInvocationId,evaluations:p.evaluations.map(e=>({id:e.id,status:'INSUFFICIENT_EVIDENCE',rationale:'Prueba de contrato; sin juicio de calidad.',evidenceIds:[]}))};const v=await f.reports.validate({packetInvocationId:p.invocationId,review});assert.equal(v.status,'VALIDATED_STRUCTURE');assert.equal(v.semanticAccuracyVerified,false);});
