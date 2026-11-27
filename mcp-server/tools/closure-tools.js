import * as z from 'zod/v4';
import {createClosureService} from '../../core/closure/closure-service.js';
import { createTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { createInstrumentedRegistrar } from '../tool-telemetry.js';
import { DEFAULT_STORAGE_ROOT } from '../../core/storage/plan-store.js';
export function registerClosureTools(server,service=createClosureService()){
 const inputSchema=z.object({executionId:z.uuid()}).strict();
 const telemetry=createTelemetry({storageRoot:DEFAULT_STORAGE_ROOT});
 const instrument=createInstrumentedRegistrar(server,telemetry,{defaultErrorType:'EXECUTION_CLOSURE_ERROR',errorSlice:1200,toStderr:false});
 const register=(name,title,description,fn)=>instrument(name,{title,description,inputSchema},fn);
 register('evaluate_execution_exit','Evaluar criterios de salida','Calcula criterios desde plan aprobado, resultados, evidencias verificadas y defectos (consolidación automática en el flujo nuevo, o triage v1 en el histórico). No libera, no altera resultados ni sella.',service.evaluate);
 register('finalize_execution','Cerrar documentalmente de forma automática','Sella el registro automáticamente si cumple sus requisitos de integridad y es elegible, con una decisión de sistema coherente con los criterios de salida; no requiere comando humano ni aprobación de triage. No es aprobación de liberación. Si no es elegible o ya está sellado, no lanza: devuelve el estado para que el informe continúe.',service.autoSeal);
 register('verify_execution_closure','Verificar cierre e integridad','Comprueba un sello documental v2 existente y sus archivos. No genera sello ni autoriza liberación.',service.verify);
}
