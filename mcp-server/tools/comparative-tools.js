import * as z from 'zod/v4';
import { createComparativeRunner } from '../../core/reporting/comparative.js';
export function registerComparativeTools(server,runner=createComparativeRunner()){
 server.registerTool('generate_comparative_reports',{title:'Generar comparación histórica de accesibilidad',description:'Compara 24 escaneos MCP históricos y su consolidación por UUID. Valida alcance, configuración, métricas y referencias; genera JSON, Markdown y dashboard independientes. No repite pruebas ni certifica WCAG; no sella los datos históricos. Solo coincidencias exactas por regla y selector.',inputSchema:z.object({sourceInvocationId:z.uuid(),consolidationInvocationId:z.uuid()}).strict()},async args=>{try{return {content:[{type:'text',text:JSON.stringify(await runner.generate(args))}]};}catch(e){return {isError:true,content:[{type:'text',text:JSON.stringify({type:'COMPARATIVE_REPORTS',status:'ERROR',error:String(e.message??e).slice(0,1200)})}]};}});
}
