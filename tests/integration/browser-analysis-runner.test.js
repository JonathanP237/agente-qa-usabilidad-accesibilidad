import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { chromium } from 'playwright';
import { analyzePage } from '../../core/browser/page-analyzer.js';
import { traceKeyboard, probeKeyboardActivation } from '../../core/browser/keyboard-analyzer.js';
import { writeJsonAtomic } from '../../core/storage/json-storage.js';
import { createPageRunner, createKeyboardRunner } from '../../core/browser/browser-analysis-runner.js';

const URL='http://127.0.0.1:3000/v2/';
const INPUT={version:'1.0.1',device:'desktop'};
const html=(excluded=false)=>`<!doctype html><html lang="es"><head><title>Laboratorio</title></head><body data-version="1.0.1"><main><h1>Productos</h1><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3C/svg%3E"><label for="search">Buscar</label><input id="search"><button data-add="keyboard" ${excluded?'tabindex="-1"':''}>Agregar teclado</button><span id="cart-count">0</span></main><script>document.querySelector('button').addEventListener('click',()=>{document.querySelector('#cart-count').textContent='1';});</script></body></html>`;
async function fixture(t, excluded=false){
 const root=await mkdtemp(join(tmpdir(),'uxa-browser-integration-'));t.after(()=>rm(root,{recursive:true,force:true}));
 // Intercepta el laboratorio local: no requiere iniciar el SUT ni realiza peticiones externas.
 const launch=async options=>{const browser=await chromium.launch(options);return {version:()=>browser.version(),close:()=>browser.close(),newContext:async config=>{const context=await browser.newContext(config);try{await context.route('**/*',route=>route.request().url()===URL?route.fulfill({status:200,contentType:'text/html',body:html(excluded)}):route.abort());return context;}catch(e){await context.close();throw e;}}};};
 return {reportsRoot:root,launch,writeJsonAtomic,analyzePage,traceKeyboard,probeKeyboardActivation};
}
const read=async path=>JSON.parse(await readFile(path,'utf8'));
async function assertPng(r,name){const bytes=await readFile(join(dirname(r.reportPath),name));assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');}

test('Analiza DOM y ARIA Snapshot reales y guarda evidencia PNG',async t=>{const deps=await fixture(t);const r=await createPageRunner(deps)(INPUT);assert.equal(r.status,'ANALYZED',r.error);assert.equal(r.summary.metrics.headings,1);assert.equal(r.summary.metrics.imagesWithoutAlt,1);assert.equal(r.summary.metrics.fieldsWithoutAssociatedHtmlLabel,0);assert.match((await read(r.reportPath)).results.result.analysis.ariaSnapshot,/Productos/);assert.equal(r.evidence[0].status,'CAPTURED');await assertPng(r,'page.png');});
test('Ejecuta Tab y activaciones reales e independientes mediante Enter y Espacio',async t=>{const deps=await fixture(t);const r=await createKeyboardRunner(deps)(INPUT);assert.equal(r.status,'ANALYZED',JSON.stringify(r.summary));assert.equal(r.summary.completedOperations,4);assert.ok(r.summary.operations.forward.focusSample.some(s=>s.dataAdd==='keyboard'));for(const key of ['enter','space']){const a=r.summary.operations[key];assert.equal(a.reachability,'REACHED');assert.equal(a.before,'0');assert.equal(a.after,'1');assert.equal(a.activationStatus,'PASSED');await assertPng(r,`${key}.png`);}await assertPng(r,'search-focus.png');});
test('No fuerza activación de un botón excluido del orden secuencial',async t=>{const deps=await fixture(t,true);const r=await createKeyboardRunner(deps)(INPUT);assert.equal(r.status,'ANALYZED',JSON.stringify(r.summary));assert.ok(!r.summary.operations.forward.focusSample.some(s=>s.dataAdd==='keyboard'));for(const key of ['enter','space']){const a=r.summary.operations[key];assert.equal(a.reachability,'NOT_REACHED');assert.equal(a.activationStatus,'NOT_ATTEMPTED');assert.equal(a.before,'0');assert.equal(a.after,null);}});
