import { createTestDesignRunner } from '../../core/planning/test-design.js';
import { PrepareTestDesignSchema, SaveTestPlanMcpSchema, normalizeTestDesignMcpInput } from '../../core/planning/test-design-schema.js';
import { RequirementsInputSchema, RequirementsAnalysisSchema } from '../../core/requirements/requirements-schema.js';
import { TestPlanSchema } from '../../core/schemas/test-plan.js';
import { savePlan } from '../../core/storage/plan-store.js';
export function registerTestDesignTools(server){
 const runner=createTestDesignRunner({parseInput:v=>RequirementsInputSchema.parse(v),parseAnalysis:v=>RequirementsAnalysisSchema.parse(v),parsePlan:v=>TestPlanSchema.parse(v),savePlan});
 function register(name,title,description,inputSchema,fn){server.registerTool(name,{title,description,inputSchema},async args=>{let result;try{result=await fn(args);}catch(e){result={status:'ERROR',error:String(e.message??e).slice(0,1500),reportPath:null};}console.error(name,result.planId??'',result.status);return {isError:result.status==='ERROR',content:[{type:'text',text:JSON.stringify(result)}]};});}
 register('prepare_test_design','Preparar diseño de pruebas','Recupera paquete y análisis validados por UUID y versión. Devuelve requisitos elegibles, criterios, herramientas, catálogo de oráculos y brechas. No diseña ni ejecuta pruebas por sí solo.',PrepareTestDesignSchema,runner.prepare);
 register('save_test_plan','Guardar plan de pruebas borrador','Valida casos propuestos por IA, oracleId obligatorio, alcance, referencias, operaciones y brechas; WEB_UI_ASSERTIONS admite webTask.sequence declarativa aprobable; persiste plan DRAFT con hash mediante almacenamiento existente. No aprueba ni ejecuta. Un plan por versión.',SaveTestPlanMcpSchema,args=>runner.save(normalizeTestDesignMcpInput(args)));
}
