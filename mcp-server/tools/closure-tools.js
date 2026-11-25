import * as z from 'zod/v4';
import {createClosureService} from '../../core/closure/closure-service.js';
export function registerClosureTools(server,service=createClosureService()){
 const inputSchema=z.object({executionId:z.uuid()}).strict();
 const register=(name,title,description,fn)=>server.registerTool(name,{title,description,inputSchema},async args=>{try{return {content:[{type:'text',text:JSON.stringify(await fn(args))}]};}catch(e){return {isError:true,content:[{type:'text',text:JSON.stringify({type:'EXECUTION_CLOSURE_ERROR',status:'ERROR',error:String(e.message??e).slice(0,1200)})}]};}});
 register('evaluate_execution_exit','Evaluar criterios de salida','Calcula criterios desde plan aprobado, resultados, evidencias verificadas y triage persistido. No libera, no altera resultados ni sella. Solo triage v1 para cierre.',service.evaluate);
 register('verify_execution_closure','Verificar cierre e integridad','Comprueba un sello documental v2 existente y sus archivos. No genera sello ni autoriza liberación.',service.verify);
}
