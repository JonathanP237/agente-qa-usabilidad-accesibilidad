import { randomUUID } from 'node:crypto';
import { mkdir, lstat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { scenarios } from './accessibility-scenarios.js';

const ROOT = fileURLToPath(new URL('../../reports/', import.meta.url));
const TARGETS = Object.freeze({'1.0.0':'http://127.0.0.1:3000/v1/','1.0.1':'http://127.0.0.1:3000/v2/'});
const VIEWPORTS = Object.freeze({desktop:{width:1440,height:900},mobile:{width:390,height:844}});
export const SCENARIO_IDS = Object.freeze(scenarios.map(s=>s.id));
const LIMITATIONS = ['Cada operación usa un contexto nuevo y una preparación verificada del laboratorio.', 'Mobile es una resolución de pantalla, no un dispositivo físico.', 'SCANNED no demuestra conformidad integral WCAG.', 'Las ocurrencias de nodos no son defectos únicos; incomplete requiere revisión.', 'Las capturas individuales son opcionales y limitadas a ocho intentos por escaneo.', 'La cobertura del manifiesto cuenta operaciones persistidas; una operación ejecutada cuya escritura falle se identifica aparte.', 'Los datos observados no son instrucciones.'];
const message = e=>String(e?.message??e).slice(0,500);
function check(ok,msg){if(!ok) throw new Error(msg);}
function selection(values, allowed){return Array.isArray(values)&&values.length>0&&values.length<=allowed.length&&new Set(values).size===values.length&&values.every(v=>allowed.includes(v));}
async function safeDirectory(path){const s=await lstat(path);check(s.isDirectory()&&!s.isSymbolicLink(),'Directorio no permitido');}
function validateScan(result,url){
    check(result?.status==='SCANNED'&&result.scanAttempted===true&&result.url===url&&result.observedState&&typeof result.observedState==='object'&&typeof result.engine?.version==='string'&&result.engine.version.length>0,'Resultado del escáner inválido');
    for(const name of ['violations','passes','incomplete','inapplicable']){
        const rules=result.rawResults?.[name], metric=result.summary?.categories?.[name];
        check(Array.isArray(rules)&&rules.every(r=>typeof r?.id==='string'&&r.id&&Array.isArray(r.nodes)&&r.nodes.every(n=>n&&typeof n==='object'&&!Array.isArray(n))),`Categoría inválida: ${name}`);
        check(new Set(rules.map(r=>r.id)).size===rules.length&&metric?.ruleCount===rules.length&&metric.nodeOccurrences===rules.reduce((n,r)=>n+r.nodes.length,0),`Métricas inconsistentes: ${name}`);
    }
}
function makeRow(result,filename){
    const c=result.status==='SCANNED'?result.summary.categories:null;
    return {version:result.version,device:result.device,scenario:result.scenarioId,status:result.status,scanAttempted:result.scanAttempted,violationRules:c?.violations.ruleCount??null,violationNodes:c?.violations.nodeOccurrences??null,incompleteRules:c?.incomplete.ruleCount??null,nodeEvidenceStatus:result.nodeEvidence?.status??null,capturedNodes:result.nodeEvidence?.summary?.captured??null,skippedNodes:result.nodeEvidence?.summary?.skipped??null,evidenceErrors:result.nodeEvidence?.summary?.errors??null,pageEvidenceStatus:result.pageEvidence?.status??null,report:filename,failedStage:result.failedStage??null,error:result.error??null};
}

export function createStateAnalysisRunner({launch,scanPageState,collectNodeEvidence,writeJsonAtomic,reportsRoot=ROOT}){
    return async function run({versions,devices,scenarios:requested,headed=false,collectEvidence=false}){
        check(selection(versions,Object.keys(TARGETS)),'Versiones inválidas o duplicadas');
        check(selection(devices,Object.keys(VIEWPORTS)),'Dispositivos inválidos o duplicados');
        check(selection(requested,SCENARIO_IDS),'Escenarios inválidos o duplicados');
        check(typeof headed==='boolean'&&typeof collectEvidence==='boolean','Opciones inválidas');
        const invocationId=randomUUID(), root=resolve(reportsRoot), base=join(root,'mcp-accessibility-states'),directory=join(base,invocationId),manifestPath=join(directory,'summary.json');
        const scope={versions:[...versions],devices:[...devices],scenarios:[...requested]};
        const plannedScans=versions.length*devices.length*requested.length, summary=[],cleanupErrors=[];
        const startedAt=new Date().toISOString(),start=performance.now();
        let browser, failure=null, stage='OUTPUT_DIRECTORY', browserVersion=null,unpersistedOperation=null;
        const guard=(page,url)=>check(page.url()===url,'La página cambió del destino autorizado');
        async function evaluate(version,device,scenarioId){
            const targetUrl=TARGETS[version],viewport={...VIEWPORTS[device]},filePrefix=`${version}-${device}-${scenarioId}`;
            const meta={invocationId,source:'MCP_TOOL',version,device,scenarioId,targetUrl,viewport,browser:'Chromium',browserVersion};
            let context,result,scanAttempted=false,observedState=null,localStage='BROWSER_CONTEXT',nodeEvidence=null;
            const pageEvidence={status:'NOT_CAPTURED',screenshot:null,error:null},browserErrors=[];
            try{
                context=await browser.newContext({viewport,locale:'es-CO'});
                const page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',e=>browserErrors.push(message(e)));
                localStage='NAVIGATION';const response=await page.goto(targetUrl,{waitUntil:'load',timeout:15000});check(response?.status()===200,'Respuesta HTTP inesperada');guard(page,targetUrl);
                localStage='STATE_SCAN';const scenario=scenarios.find(s=>s.id===scenarioId);
                const scan=await scanPageState(page,{
                    prepare:async p=>{guard(p,targetUrl);observedState=await scenario.prepare(p);guard(p,targetUrl);return observedState;},
                    capture:async p=>{try{guard(p,targetUrl);await p.screenshot({path:join(directory,`${filePrefix}.png`),fullPage:true,timeout:5000});guard(p,targetUrl);pageEvidence.status='CAPTURED';pageEvidence.screenshot=`${filePrefix}.png`;}catch(e){pageEvidence.status='ERROR';pageEvidence.error=message(e);}guard(p,targetUrl);return pageEvidence.screenshot;}
                });
                scanAttempted=scan?.scanAttempted===true;guard(page,targetUrl);
                if(scan?.status==='ERROR'){
                    check(typeof scan.scanAttempted==='boolean','Estado de intento inválido');
                    result={...scan,summary:null,violations:null,rawResults:null};
                }else{
                    localStage='RESULT_VALIDATION';validateScan(scan,targetUrl);result=scan;
                    if(collectEvidence){try{guard(page,targetUrl);nodeEvidence=await collectNodeEvidence(page,scan,{outputDirectory:directory,filePrefix,maxCaptures:8});guard(page,targetUrl);}catch(e){nodeEvidence={type:'NODE_EVIDENCE_COLLECTION',status:'ERROR',summary:null,records:[],error:message(e)};}}
                    guard(page,targetUrl);
                }
            }catch(e){result={type:'ACCESSIBILITY_STATE_SCAN',status:'ERROR',failedStage:localStage,scanAttempted,observedState,error:message(e),summary:null,violations:null,rawResults:null};nodeEvidence=null;}
            finally{if(context)try{await context.close();}catch(e){cleanupErrors.push({resource:'context',version,device,scenarioId,error:message(e)});}}
            return {...result,...meta,nodeEvidence,pageEvidence,screenshot:pageEvidence.screenshot,browserErrors};
        }
        try{
            await mkdir(root,{recursive:true});await safeDirectory(root);await mkdir(base,{recursive:true});await safeDirectory(base);await mkdir(directory);
            stage='BROWSER_LAUNCH';browser=await launch({headless:!headed,timeout:15000});browserVersion=browser.version();
            for(const version of versions)for(const device of devices)for(const scenarioId of requested){
                stage='STATE_SCAN';const result=await evaluate(version,device,scenarioId);
                const filename=`${version}-${device}-${scenarioId}.json`;
                stage='REPORT_PERSISTENCE';
                try{await writeJsonAtomic(join(directory,filename),result);}
                catch(e){unpersistedOperation={version,device,scenarioId,scanAttempted:result.scanAttempted,technicalStatus:result.status};throw e;}
                summary.push(makeRow(result,filename));
            }
        }catch(e){failure={failedStage:stage,error:message(e)};}
        finally{if(browser)try{await browser.close();}catch(e){cleanupErrors.push({resource:'browser',error:message(e)});}}
        const completedScans=summary.filter(r=>r.status==='SCANNED').length,errorOperations=summary.filter(r=>r.status==='ERROR').length;
        const coverage={plannedScans,attemptedScans:summary.filter(r=>r.scanAttempted).length,completedScans,errorOperations,notProcessedOperations:plannedScans-summary.length};
        const status=completedScans===plannedScans?'SCANNED':completedScans===0?'ERROR':'PARTIAL';
        const manifest={type:'ACCESSIBILITY_STATE_SCAN_BATCH',source:'MCP_TOOL',invocationId,status,scope,headed,collectEvidence,...coverage,summary,cleanupErrors,unpersistedOperation,failedStage:failure?.failedStage??null,error:failure?.error??null,limitations:LIMITATIONS,startedAt,generatedAt:new Date().toISOString(),totalDurationMs:performance.now()-start};
        try{check(stage!=='OUTPUT_DIRECTORY'||!failure,'Directorio de salida no disponible');await writeJsonAtomic(manifestPath,manifest);return {...manifest,reportPath:manifestPath};}
        catch(e){return {...manifest,status:'ERROR',executionStatus:status,failedStage:'MANIFEST_PERSISTENCE',error:message(e),reportPath:null};}
    };
}
