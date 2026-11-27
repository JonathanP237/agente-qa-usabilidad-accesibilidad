import * as z from 'zod/v4';
import { DEFAULT_STORAGE_ROOT } from '../../core/storage/plan-store.js';
import { requireExecutionDirectory } from '../../core/storage/execution-paths.js';
import { createClosureService } from '../../core/closure/closure-service.js';
import { createReportingRunner } from '../../core/reporting/reporting.js';
import { createTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { createInstrumentedRegistrar } from '../tool-telemetry.js';
export function registerReportingTools(server,runner=createReportingRunner({verify:createClosureService().verify,requireExecutionDirectory,storageRoot:DEFAULT_STORAGE_ROOT})){
 const telemetry=createTelemetry({storageRoot:DEFAULT_STORAGE_ROOT});
 const instrument=createInstrumentedRegistrar(server,telemetry,{errorSlice:1200,toStderr:false,errorPayload:message=>({type:'FINAL_REPORTS',status:'ERROR',error:String(message).slice(0,1200)})});
 instrument('generate_execution_reports',{title:'Generar informe final de testing',description:'Verifica el sello v2 y genera informes Markdown, datos JSON y dashboard HTML fuera de la corrida. No repite pruebas, no modifica el sello ni certifica WCAG. Modo CLIENT genera un único informe en Markdown y PDF (más capturas selladas si existen); TECHNICAL conserva los entregables anteriores. Opcionalmente recibe ambos UUID de paquete y revisión heurística externos; revalida su vínculo sin incluirlos en el sello.',inputSchema:z.object({executionId:z.uuid(),reportMode:z.enum(['CLIENT','TECHNICAL']).optional(),packetInvocationId:z.uuid().optional(),reviewInvocationId:z.uuid().optional()}).strict().refine(a=>(a.packetInvocationId===undefined)===(a.reviewInvocationId===undefined),{message:"Se requieren ambos UUID heurísticos"})},runner.generate);
}
