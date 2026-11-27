// Declarative, bounded UI contracts for trusted local laboratory pages.
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {join} from 'node:path';
import {resolveTarget,restrictLocalContext} from '../config/web-target.js';
export const WEB_TASK_TOOLS=Object.freeze(['run_usability_tasks','analyze_error_recovery','analyze_keyboard']);
const need=(v,m)=>{if(!v)throw new Error(m);};
// Error de contrato accionable (aditivo): conserva el mensaje histórico como prefijo
// de .message para no romper comparaciones existentes, y adjunta campos estructurados
// (code, field, constraint, fix, retryable) para que el agente identifique y corrija
// sin reintentar con los mismos argumentos. No flexibiliza ninguna validación.
const SELECTOR_HELP='Usa un selector CSS simple sin combinadores ni espacios: etiqueta, #id, .clase, [attr] o [attr="valor"] concatenados (p. ej. [data-service] o #cards). No uses descendientes ("a b"), ">", XPath ni motores de selector.';
function contractError(base,{code,field,constraint,fix,retryable=false}={}){
 const detail=[fix?`Acción: ${fix}`:null,`Reintentar con los mismos argumentos: ${retryable?'sí':'no'}`].filter(Boolean).join('. ');
 const error=new Error(detail?`${base} — ${detail}`:base);
 error.code=code??'WEB_CONTRACT';error.field=field??null;error.constraint=constraint??null;error.retryable=retryable;
 return error;
}
const needField=(v,base,info)=>{if(!v)throw contractError(base,info);};
const keys=(o,a)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===a.length&&a.every(k=>Object.hasOwn(o,k));
const str=(x,n=200)=>typeof x==='string'&&x.length>0&&x.length<=n;
// Simple CSS only, no combinators, arbitrary selectors engines, scripts or XPath.
const selector=/^(?:[a-zA-Z][\w-]*)?(?:[.#][\w-]+|\[[a-zA-Z][\w-]*(?:="[\w .:@-]+")?\])*$/;
const sel=x=>str(x,160)&&selector.test(x);
const key=/^(?:Tab|Shift\+Tab|Enter|Space|Escape|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|Backspace|Delete|Control\+A|[a-zA-Z0-9@. _-])$/;
export const WEB_TASK_GUIDE={oracleId:'WEB_UI_ASSERTIONS',contractVersion:1,tools:WEB_TASK_TOOLS,mode:'AUTOMATED',description:'Acciones y comprobaciones DOM ordenadas, propuestas por IA y aprobadas dentro del plan. Sin código libre.',actions:['click','fill','select','press','type'],checks:['visible','hidden','countVisible','textContains','valueEquals','attributeEquals','focused'],limitations:'Solo una página local, datos ficticios, sin envío HTTP de escritura ni navegación a otras páginas. No es evaluación humana ni recorrido adaptativo.'};
export function validateWebTask(task,tool){
 need(WEB_TASK_TOOLS.includes(tool)&&keys(task,['sequence'])&&Array.isArray(task.sequence)&&task.sequence.length>=2&&task.sequence.length<=48,'Contrato web inválido');
 let actions=0,checks=0;
 for(const s of task.sequence){
  need(s&&typeof s==='object','Paso web inválido');
  if(s.kind==='action'){
   actions++;
   if(s.action==='press'||s.action==='type'){needField(keys(s,['kind','action','value'])&&str(s.value,120)&&(s.action!=='press'||key.test(s.value)),'Tecla o texto inválido',{code:'WEB_KEY_INVALID',field:'value',constraint:'press admite solo teclas permitidas (Tab, Shift+Tab, Enter, Space, Escape, flechas, Home, End, Backspace, Delete, Control+A o un carácter); type admite texto de hasta 120 caracteres',fix:'Usa una tecla permitida para press o un texto válido para type',retryable:false});}
   else if(s.action==='click'){needField(keys(s,['kind','action','selector'])&&sel(s.selector),'Selector click inválido',{code:'WEB_SELECTOR_INVALID',field:'selector',constraint:SELECTOR_HELP,fix:'Corrige el selector a un CSS simple sin combinadores',retryable:false});}
   else {needField(['fill','select'].includes(s.action)&&keys(s,['kind','action','selector','value'])&&sel(s.selector)&&typeof s.value==='string'&&s.value.length<=120,'Acción web inválida',{code:'WEB_ACTION_INVALID',field:'selector/value',constraint:`La acción debe ser fill o select, con selector CSS simple y value de hasta 120 caracteres. ${SELECTOR_HELP}`,fix:'Revisa action, selector y value',retryable:false});}
   if(tool==='analyze_keyboard')need(['press','type'].includes(s.action),'Teclado no admite acciones con ratón ni fill');
  }else{
   needField(s.kind==='check'&&sel(s.selector),'Comprobación web inválida',{code:'WEB_CHECK_SELECTOR_INVALID',field:'selector',constraint:SELECTOR_HELP,fix:'En un paso de comprobación usa kind:"check" y un selector CSS simple sin combinadores (p. ej. [data-service] en vez de "#cards article")',retryable:false});checks++;
   if(['visible','hidden','focused'].includes(s.check))need(keys(s,['kind','check','selector']),'Comprobación inválida');
   else if(s.check==='countVisible')need(keys(s,['kind','check','selector','expected'])&&Number.isInteger(s.expected)&&s.expected>=0&&s.expected<=100,'Conteo inválido');
   else if(s.check==='attributeEquals')need(keys(s,['kind','check','selector','attribute','expected'])&&/^(?:aria-[a-z-]+|role|disabled|required|hidden|alt)$/.test(s.attribute)&&typeof s.expected==='string'&&s.expected.length<=160,'Atributo inválido');
   else need(['textContains','valueEquals'].includes(s.check)&&keys(s,['kind','check','selector','expected'])&&typeof s.expected==='string'&&s.expected.length<=200&&(s.check!=='textContains'||s.expected.length>0),'Comprobación inválida');
  }
 }
 need(actions>0&&checks>0&&task.sequence.at(-1).kind==='check','Se necesita una acción y comprobación final');
 if(tool==='analyze_error_recovery')need(task.sequence.some((s,i)=>s.kind==='check'&&task.sequence.slice(0,i).some(x=>x.kind==='action')&&task.sequence.slice(i+1).some(x=>x.kind==='action')),'Recuperación exige comprobación intermedia antes de corregir');
 if(tool==='analyze_keyboard')need(task.sequence.some(s=>s.action==='press'&&['Tab','Shift+Tab'].includes(s.value))&&task.sequence.some((s,i)=>s.check==='focused'&&task.sequence.slice(0,i).some(x=>x.action==='press'&&['Tab','Shift+Tab'].includes(x.value))),'Teclado exige navegación y comprobación de foco');
 return structuredClone(task);
}
export function webTaskVerdict(task,tool,report){
 validateWebTask(task,tool);
 const rows=report?.observations;
 if(!Array.isArray(rows)||rows.length>task.sequence.length)return {status:'INCONCLUSIVE',reason:'Historial web inconsistente'};
 for(let i=0;i<rows.length;i++){
  const r=rows[i],s=task.sequence[i];
  if(!r||r.index!==i||r.kind!==s.kind||!['DONE','ERROR','OBSERVED'].includes(r.status))return {status:'INCONCLUSIVE',reason:'Historial web inconsistente'};
  if(r.status==='ERROR')return i===rows.length-1?{status:'ERROR',reason:'No se completó una operación del navegador'}:{status:'INCONCLUSIVE',reason:'Historial continúa después de error'};
  if(s.kind==='action'&&r.status!=='DONE'||s.kind==='check'&&r.status!=='OBSERVED')return {status:'INCONCLUSIVE',reason:'Estado web inconsistente'};
  if(s.kind==='check'){
   const expected=['visible','focused'].includes(s.check)?true:s.check==='hidden'?false:s.expected;
   if(typeof r.actual!==typeof expected&&!(s.check==='attributeEquals'&&r.actual===null))return {status:'INCONCLUSIVE',reason:'Observación no verificable'};
   const pass=s.check==='textContains'?r.actual.includes(expected):r.actual===expected;
   if(!pass)return i===rows.length-1?{status:'FAILED',reason:`No se cumplió la comprobación ${i+1} (${s.check})`}:{status:'INCONCLUSIVE',reason:'Historial continúa después de fallo'};
  }
 }
 return rows.length===task.sequence.length?{status:'PASSED'}:{status:'INCONCLUSIVE',reason:'Historial incompleto'};
}
async function observe(page,s){
 const l=page.locator(s.selector),n=await l.count();need(n<=100,'Demasiados elementos');
 if(s.check==='countVisible'){let count=0;for(let i=0;i<n;i++)if(await l.nth(i).isVisible())count++;return count;}
 if(s.check==='hidden'&&n===0)return false;
 if(['visible','focused'].includes(s.check)&&n===0)return false;
 need(n===1,'Selector ausente o ambiguo');
 if(['visible','hidden'].includes(s.check))return l.isVisible();
 if(s.check==='focused')return l.evaluate(el=>el===el.ownerDocument.activeElement);
 if(s.check==='attributeEquals'){const v=await l.getAttribute(s.attribute);need(v===null||v.length<=2000,'Atributo observado demasiado largo');return v;}
 need(await l.isVisible(),'Elemento no visible');
 if(s.check==='valueEquals'){const v=await l.inputValue({timeout:3000});need(v.length<=2000,'Valor observado demasiado largo');return v;}
 const t=await l.innerText({timeout:3000});need(t.length<=2000,'Texto observado demasiado largo');return t;
}
async function act(page,s){
 if(s.action==='press')return page.keyboard.press(s.value==='Space'?'Space':s.value);
 if(s.action==='type')return page.keyboard.type(s.value);
 const l=page.locator(s.selector);need(await l.count()===1&&await l.isVisible(),'Control ausente, oculto o ambiguo');
 if(s.action==='click')return l.click({timeout:3000});
 if(s.action==='fill')return l.fill(s.value,{timeout:3000});
 return l.selectOption(s.value,{timeout:3000});
}
export function createWebTaskRunner({launch,writeJsonAtomic,reportsRoot}){
 return async function run(args,tool){
  const {version,device,headed,targetUrl,webTask}=args,task=validateWebTask(webTask,tool);resolveTarget(version,targetUrl);need(typeof targetUrl==='string'&&['desktop','mobile'].includes(device)&&headed===false,'Parámetros web inválidos');
  const invocationId=randomUUID(),generatedStart=new Date().toISOString(),start=performance.now(),observations=[];let browser,context,page,error=null,blocked=false,cleanupError=false;
  const inScope=()=>{const u=new URL(page.url());u.hash='';return u.href===targetUrl;};
  try{
   browser=await launch({headless:true,timeout:15000});context=await browser.newContext({viewport:device==='desktop'?{width:1440,height:900}:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
   await restrictLocalContext(context,targetUrl,()=>{blocked=true;});
   // Do not allow websocket communication or popup interactions in this local lab mode.
   if(typeof context.routeWebSocket==='function')await context.routeWebSocket('**/*',ws=>{blocked=true;ws.close();});
   page=await context.newPage();page.setDefaultTimeout(3000);context.on('page',p=>{if(p!==page){blocked=true;void p.close().catch(()=>{});}});page.on('dialog',d=>{blocked=true;void d.dismiss().catch(()=>{});});
   const response=await page.goto(targetUrl,{waitUntil:'load',timeout:15000});need(response?.status()===200&&inScope()&&!blocked,'Navegación inicial no autorizada o fallida');
   for(const [index,s] of task.sequence.entries()){
    const row={index,kind:s.kind};
    try{need(inScope()&&!blocked,'Destino o tráfico no autorizado');if(s.kind==='action'){await act(page,s);row.status='DONE';}else{row.actual=await observe(page,s);row.status='OBSERVED';}need(inScope()&&!blocked,'Destino o tráfico no autorizado');}
    catch{delete row.actual;row.status='ERROR';}
    observations.push(row);
    const partial=webTaskVerdict(task,tool,{observations});if(['FAILED','ERROR'].includes(partial.status)||partial.reason==='Observación no verificable')break;
   }
  }catch{error='No se pudo iniciar o continuar el navegador dentro del alcance';}
  finally{if(context)try{await context.close();}catch{cleanupError=true;}if(browser)try{await browser.close();}catch{cleanupError=true;}}
  const report={type:'WEB_TASK_EXECUTION',source:'MCP_TOOL',invocationId,tool,version,device,headed,targetUrl,webTask:task,observations,startedAt:generatedStart,generatedAt:new Date().toISOString(),durationMs:performance.now()-start,error,blocked,cleanupError};
  report.status=error||blocked||cleanupError?'ERROR':webTaskVerdict(task,tool,report).status;
  const reportPath=join(reportsRoot,'mcp-web-tasks',invocationId,'task.json');await writeJsonAtomic(reportPath,report);return {...report,reportPath};
 };
}
