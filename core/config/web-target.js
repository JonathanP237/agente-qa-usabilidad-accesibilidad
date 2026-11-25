// Alcance inicial reutilizable para laboratorios locales de confianza. No es un sandbox.
export const LAB_TARGETS=Object.freeze({'1.0.0':'http://127.0.0.1:3000/v1/','1.0.1':'http://127.0.0.1:3000/v2/'});
export const WEB_VERSION=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
export const WEB_TOOLS=Object.freeze(['scan_accessibility','analyze_page','run_usability_tasks','analyze_error_recovery','analyze_keyboard']);
export function localUrl(value){
 if(typeof value!=='string'||value.length>500)throw new Error('URL local inválida');
 const u=new URL(value);
 if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.username||u.password||u.hash||u.search||u.href!==value)throw new Error('Use URL HTTP canónica, local 127.0.0.1 con puerto explícito, sin credenciales, consultas ni fragmentos');
 return u.href;
}
export function resolveTarget(version,targetUrl){
 if(targetUrl===undefined){if(!Object.hasOwn(LAB_TARGETS,version))throw new Error('Versión no autorizada');return LAB_TARGETS[version];}
 if(typeof version!=='string'||!WEB_VERSION.test(version))throw new Error('Versión inválida');return localUrl(targetUrl);
}
export function webPlan(plan){return plan.scope?.baseUrl!==LAB_TARGETS[plan.productVersion]&&plan.testCases?.length>0&&plan.testCases.every(c=>Object.hasOwn(c.testData?.operation?.args??{},'targetUrl'));}
export function resolvePlanTarget(plan){
 if(!webPlan(plan)){if(!Object.hasOwn(LAB_TARGETS,plan.productVersion))throw new Error('Versión fuera del laboratorio');return LAB_TARGETS[plan.productVersion];}
 const u=resolveTarget(plan.productVersion,plan.scope.baseUrl);
 if(!plan.testCases.every(c=>c.executionMode==='AUTOMATED'&&WEB_TOOLS.includes(c.testData.operation.tool)&&c.testData.operation.args.targetUrl===u))throw new Error('Operación ajena al alcance web');
 return u;
}
export async function restrictLocalContext(context,url,onBlocked=()=>{}){
 const origin=new URL(url).origin;
 await context.route('**/*',async route=>{
  try{const req=route.request();if(new URL(req.url()).origin!==origin||!['GET','HEAD'].includes(req.method())||(req.isNavigationRequest()&&req.url()!==url)){onBlocked();await route.abort();return;}
   const response=await route.fetch({maxRedirects:0,timeout:15000});if(response.status()>=300&&response.status()<400){onBlocked();await route.abort();return;}await route.fulfill({response});
  }catch{onBlocked();await route.abort().catch(()=>{});}
 });
}
