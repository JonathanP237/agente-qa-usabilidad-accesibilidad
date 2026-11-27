import * as z from 'zod/v4';
import { createComparativeRunner } from '../../core/reporting/comparative.js';
import { createTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { createInstrumentedRegistrar } from '../tool-telemetry.js';
import { DEFAULT_STORAGE_ROOT } from '../../core/storage/plan-store.js';
export function registerComparativeTools(server,runner=createComparativeRunner()){
 const telemetry=createTelemetry({storageRoot:DEFAULT_STORAGE_ROOT});
 const instrument=createInstrumentedRegistrar(server,telemetry,{errorSlice:1200,toStderr:false,errorPayload:message=>({type:'COMPARATIVE_REPORTS',status:'ERROR',error:String(message).slice(0,1200)})});
 instrument('generate_comparative_reports',{title:'Generar comparación histórica de accesibilidad',description:'Compara 24 escaneos MCP históricos y su consolidación por UUID. Valida alcance, configuración, métricas y referencias; genera JSON, Markdown y dashboard independientes. No repite pruebas ni certifica WCAG; no sella los datos históricos. Solo coincidencias exactas por regla y selector.',inputSchema:z.object({sourceInvocationId:z.uuid(),consolidationInvocationId:z.uuid()}).strict()},runner.generate);
}
