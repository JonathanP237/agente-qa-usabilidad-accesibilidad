import { createTestDesignRunner } from '../../core/planning/test-design.js';
import { PrepareTestDesignSchema, SaveTestPlanMcpSchema, normalizeTestDesignMcpInput } from '../../core/planning/test-design-schema.js';
import { RequirementsInputSchema, RequirementsAnalysisSchema } from '../../core/requirements/requirements-schema.js';
import { TestPlanSchema } from '../../core/schemas/test-plan.js';
import { savePlan } from '../../core/storage/plan-store.js';
import { createTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { createInstrumentedRegistrar } from '../tool-telemetry.js';
import { DEFAULT_STORAGE_ROOT } from '../../core/storage/plan-store.js';
export function registerTestDesignTools(server){
 const runner=createTestDesignRunner({parseInput:v=>RequirementsInputSchema.parse(v),parseAnalysis:v=>RequirementsAnalysisSchema.parse(v),parsePlan:v=>TestPlanSchema.parse(v),savePlan});
 const telemetry=createTelemetry({storageRoot:DEFAULT_STORAGE_ROOT});
 const instrument=createInstrumentedRegistrar(server,telemetry,{errorSlice:1500,layer:'ORCHESTRATION',errorPayload:message=>({status:'ERROR',error:String(message).slice(0,1500),reportPath:null})});
 function register(name,title,description,inputSchema,fn){instrument(name,{title,description,inputSchema},fn,{resultStatusError:true,layer:'ORCHESTRATION'});}
 register('prepare_test_design','Preparar diseño de pruebas','Recupera paquete y análisis validados por UUID y versión. Devuelve requisitos elegibles, criterios, herramientas, catálogo de oráculos y brechas. No diseña ni ejecuta pruebas por sí solo.',PrepareTestDesignSchema,runner.prepare);
 register('save_test_plan','Guardar plan de pruebas borrador','Valida casos propuestos por IA, oracleId obligatorio, alcance, referencias, operaciones y brechas; WEB_UI_ASSERTIONS admite webTask.sequence declarativa aprobable; persiste plan DRAFT con hash mediante almacenamiento existente. No aprueba ni ejecuta. Un plan por versión.',SaveTestPlanMcpSchema,args=>runner.save(normalizeTestDesignMcpInput(args)));
}
