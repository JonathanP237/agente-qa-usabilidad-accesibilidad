import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStateAnalysisRunner, SCENARIO_IDS } from '../../core/browser/state-analysis-runner.js';

const base={versions:['1.0.1'],devices:['desktop'],scenarios:['INITIAL']};
function fakePage(options={}){
    let url='',cart='0',search='',name='',email='',order='';
    const page={url:()=>url,viewportSize:()=>({width:1440,height:900}),setDefaultTimeout(){},on(){},
        async goto(target){url=options.redirect?'http://example.test/':target;return {status:()=>200};},
        async screenshot({path}){if(options.captureError)throw Error('captura');await writeFile(path,'fake PNG');},
        locator(selector){return {
            async count(){return options.badState?99:search==='Teclado'?1:search==='ProductoInexistente'?0:3;},
            async fill(value){if(selector==='#search')search=value;else if(selector==='#customer-name')name=value;else if(selector==='#customer-email')email=value;},
            async click(){if(selector==='[data-add="keyboard"]')cart='1';else if(selector==='#submit-order'){if(name&&email.includes('@')){cart='0';name='';email='';order='Compra simulada completada correctamente.';}else order='Revisa los campos que presentan errores.';}},
            async textContent(){return ({'#cart-count':cart,'#order-status':order,'#search-status':search==='ProductoInexistente'?'No se encontraron productos':'','#cart-total':'$129.900','#cart-status':'Agregado','#name-error':'Nombre obligatorio','#email-error':'Correo inválido'})[selector]??'';},
            async getAttribute(attribute){return attribute==='data-id'?'keyboard':'true';},
            async inputValue(){return selector==='#customer-name'?name:email;}
        };}
    };return page;
}
async function fixture(t,options={}){
    const root=await mkdtemp(join(tmpdir(),'uxa-states-'));t.after(()=>rm(root,{recursive:true,force:true}));
    const stats={launch:0,contexts:0,closed:0,browserClosed:0,scans:0,evidence:0,observed:[],viewports:[]};
    const launch=async()=>{stats.launch++;return {version:()=> 'mock',async newContext({viewport}){const idx=stats.contexts++;stats.viewports.push(viewport);return {newPage:async()=>fakePage({...options,badState:options.badState||idx===options.badAt}),async close(){stats.closed++;if(options.closeError)throw Error('context close');}};},async close(){stats.browserClosed++;}};};
    const scanPageState=async(page,{prepare,capture})=>{let state;try{state=await prepare(page);}catch(e){return {status:'ERROR',scanAttempted:false,failedStage:'PREPARATION',error:e.message};}await capture(page);stats.scans++;stats.observed.push(state);if(options.scanError)return {status:'ERROR',scanAttempted:true,failedStage:'ACCESSIBILITY_SCAN',error:'axe error'};const rawResults={violations:[{id:'image-alt',nodes:[{target:['img']}]}],passes:[],incomplete:[],inapplicable:[]};const categories=Object.fromEntries(Object.entries(rawResults).map(([k,v])=>[k,{ruleCount:v.length,nodeOccurrences:v.reduce((n,r)=>n+r.nodes.length,0)}]));if(options.badMetrics)categories.violations.nodeOccurrences=2;return {status:'SCANNED',scanAttempted:true,observedState:state,url:page.url(),engine:{version:'test'},rawResults,summary:{categories}};};
    const collectNodeEvidence=async()=>{stats.evidence++;if(options.evidenceError)throw Error('evidencia');return {status:'COMPLETE',summary:{captured:1,skipped:0,errors:0},records:[]};};
    const writeJsonAtomic=async(p,v)=>{if(options.failReport&&!p.endsWith('summary.json')||options.failManifest&&p.endsWith('summary.json'))throw Error('disco');await writeFile(p,JSON.stringify(v));};
    return {root,stats,run:createStateAnalysisRunner({launch,scanPageState,collectNodeEvidence,writeJsonAtomic,reportsRoot:root})};
}
test('Prepara los seis escenarios originales en contextos separados',async t=>{const f=await fixture(t);const r=await f.run({...base,scenarios:SCENARIO_IDS});assert.equal(r.status,'SCANNED');assert.equal(r.completedScans,6);assert.equal(f.stats.contexts,6);assert.equal(f.stats.closed,6);assert.equal(f.stats.browserClosed,1);assert.deepEqual(f.stats.observed[0],{visibleProducts:3,cartCount:0});assert.equal(f.stats.observed[1].product,'keyboard');assert.equal(f.stats.observed[2].visibleProducts,0);assert.equal(f.stats.observed[3].cartCount,'1');assert.equal(f.stats.observed[4].message,'Revisa los campos que presentan errores.');assert.equal(f.stats.observed[5].cartCount,'0');assert.equal(JSON.parse(await readFile(r.reportPath,'utf8')).summary.length,6);});
test('Selecciona versiones y resoluciones sin ampliar el alcance',async t=>{const f=await fixture(t);const r=await f.run({...base,versions:['1.0.0','1.0.1'],devices:['desktop','mobile']});assert.equal(r.plannedScans,4);assert.equal(r.completedScans,4);assert.equal(f.stats.viewports.filter(v=>v.width===390).length,2);assert.equal(f.stats.evidence,0);});
test('Rechaza listas vacías, duplicados y destinos no autorizados',async t=>{const f=await fixture(t);for(const v of [{versions:[]},{versions:['https://example.test']},{devices:['desktop','desktop']},{scenarios:['FAKE']},{headed:'true'}])await assert.rejects(f.run({...base,...v}));assert.equal(f.stats.launch,0);});
test('No escanea si la preparación o navegación falla',async t=>{for(const options of [{badState:true},{redirect:true}]){const f=await fixture(t,options);const r=await f.run(base);assert.equal(r.status,'ERROR');assert.equal(r.attemptedScans,0);assert.equal(r.summary[0].violationNodes,null);assert.equal(f.stats.scans,0);assert.equal(f.stats.closed,1);}});
test('Conserva cobertura parcial cuando falla una preparación',async t=>{const f=await fixture(t,{badAt:0});const r=await f.run({...base,devices:['desktop','mobile']});assert.equal(r.status,'PARTIAL');assert.equal(r.completedScans,1);assert.equal(r.errorOperations,1);assert.equal(r.notProcessedOperations,0);});
test('El fallo de captura general no elimina el resultado técnico',async t=>{const f=await fixture(t,{captureError:true});const r=await f.run(base);assert.equal(r.status,'SCANNED');assert.equal(r.summary[0].pageEvidenceStatus,'ERROR');assert.equal(r.summary[0].violationNodes,1);});
test('Captura nodos solo si se solicita y conserva errores de evidencia',async t=>{const f=await fixture(t,{evidenceError:true});const r=await f.run({...base,collectEvidence:true});assert.equal(r.status,'SCANNED');assert.equal(r.summary[0].nodeEvidenceStatus,'ERROR');assert.equal(f.stats.evidence,1);});
test('Rechaza métricas inconsistentes y conserva fallos del escáner',async t=>{for(const options of [{badMetrics:true},{scanError:true}]){const f=await fixture(t,options);const r=await f.run({...base,collectEvidence:true});assert.equal(r.status,'ERROR');assert.equal(r.attemptedScans,1);assert.equal(r.summary[0].violationRules,null);assert.equal(f.stats.evidence,0);}});
test('Diferencia operaciones no procesadas si falla la persistencia',async t=>{const f=await fixture(t,{failReport:true});const r=await f.run({...base,devices:['desktop','mobile']});assert.equal(r.status,'ERROR');assert.equal(r.notProcessedOperations,2);assert.equal(r.failedStage,'REPORT_PERSISTENCE');assert.equal(r.unpersistedOperation.technicalStatus,'SCANNED');assert.equal(r.unpersistedOperation.scanAttempted,true);assert.equal(f.stats.browserClosed,1);assert.ok(r.reportPath);});
test('No afirma que el manifiesto existe si falla su escritura',async t=>{const f=await fixture(t,{failManifest:true});const r=await f.run(base);assert.equal(r.status,'ERROR');assert.equal(r.executionStatus,'SCANNED');assert.equal(r.reportPath,null);});
test('Intenta cerrar Chromium aunque falle el cierre del contexto',async t=>{const f=await fixture(t,{closeError:true});const r=await f.run(base);assert.equal(r.status,'SCANNED');assert.equal(r.cleanupErrors.length,1);assert.equal(f.stats.browserClosed,1);});
