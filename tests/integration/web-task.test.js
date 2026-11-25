import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWebTaskRunner} from '../../core/execution/web-task.js';
import {writeJsonAtomic} from '../../core/storage/json-storage.js';
import {SaveTestPlanMcpSchema} from '../../core/planning/test-design-schema.js';
import * as z from 'zod/v4';
const action=(action,selector,value)=>({kind:'action',action,...(selector?{selector}:{}),...(value!==undefined?{value}:{})});
const check=(check,selector,expected)=>({kind:'check',check,selector,...(expected!==undefined?{expected}:{})});
test('Publica esquema MCP con webTask y oracleId declarativo',()=>{const s=z.toJSONSchema(SaveTestPlanMcpSchema);const c=s.properties.proposal.properties.cases.items;assert.ok(c.properties.webTask);assert.ok(c.properties.oracleId.enum.includes('WEB_UI_ASSERTIONS'));assert.ok(!c.required.includes('webTask'));});
test('Chromium real en página independiente: búsqueda, recuperación, cancelación y teclado',async t=>{
 const server=createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(`<!doctype html><html><body><input id="q"><article id="one">Documentos</article><article id="two">Otro</article><form id="form" novalidate><input id="mail" type="email" required><button id="send">Enviar</button></form><p id="error" hidden>Error</p><p id="success" hidden>Confirmado</p><button id="cancel" hidden>Cancelar</button><script>const q=document.getElementById('q'),form=document.getElementById('form'),mail=document.getElementById('mail'),err=document.getElementById('error'),ok=document.getElementById('success'),cancel=document.getElementById('cancel');q.oninput=()=>{document.getElementById('two').hidden=q.value==='Documentos';};form.onsubmit=e=>{e.preventDefault();err.hidden=mail.validity.valid;ok.hidden=!mail.validity.valid;cancel.hidden=ok.hidden;};cancel.onclick=()=>{ok.hidden=true;cancel.hidden=true;form.reset();};</script></body></html>`);});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});t.after(()=>new Promise(resolve=>server.close(resolve)));const root=await mkdtemp(join(tmpdir(),'web-task-integration-'));t.after(()=>rm(root,{recursive:true,force:true}));const targetUrl=`http://127.0.0.1:${server.address().port}/`,run=createWebTaskRunner({launch:o=>chromium.launch(o),writeJsonAtomic,reportsRoot:root});
 const cases=[['run_usability_tasks',[action('fill','#q','Documentos'),check('countVisible','article',1),check('visible','#one')]],['analyze_error_recovery',[action('fill','#mail','bad'),action('click','#send'),check('visible','#error'),check('hidden','#success'),action('fill','#mail','test@example.com'),action('click','#send'),check('visible','#success')]],['run_usability_tasks',[action('fill','#mail','test@example.com'),action('click','#send'),check('visible','#success'),action('click','#cancel'),check('hidden','#success'),check('valueEquals','#mail','')]],['analyze_keyboard',[action('press',null,'Tab'),check('focused','#q'),action('type',null,'Documentos'),check('countVisible','article',1)]]];
 for(const device of ['desktop','mobile'])for(const [tool,sequence] of cases){const r=await run({version:'3.0.0',device,headed:false,targetUrl,webTask:{sequence}},tool);assert.equal(r.status,'PASSED',JSON.stringify(r.observations));}
 const failed=await run({version:'3.0.0',device:'desktop',headed:false,targetUrl,webTask:{sequence:[action('fill','#q','Documentos'),check('countVisible','article',2)]}},'run_usability_tasks');assert.equal(failed.status,'FAILED');
});
