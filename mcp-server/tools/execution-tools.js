import {createWebTaskRunner} from '../../core/execution/web-task.js';
import * as z from 'zod/v4';
import { chromium } from 'playwright';
import { createPlanExecution } from '../../core/execution/plan-execution.js';
import { createKeyboardRunner, createPageRunner } from '../../core/browser/browser-analysis-runner.js';
import { traceKeyboard, probeKeyboardActivation } from '../../core/browser/keyboard-analyzer.js';
import { DEFAULT_STORAGE_ROOT, loadPlan } from '../../core/storage/plan-store.js';
import { loadApproval, verifyApproval } from '../../core/storage/approval-store.js';
import { startExecution, loadExecution, finishExecution, validateResultsAgainstPlan } from '../../core/storage/execution-store.js';
import { saveEvidence, verifyEvidence } from '../../core/storage/evidence-store.js';
import { TestExecutionSchema } from '../../core/schemas/test-execution.js';
import { writeJsonAtomic } from '../../core/storage/json-storage.js';
import { hashObject } from '../../core/utils/hash.js';
import { requireExecutionDirectory, requireDirectory, requireRegularFile } from '../../core/storage/execution-paths.js';
import { assertExecutionUnsealed } from '../../core/storage/defect-store.js';
import { createTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { createInstrumentedRegistrar } from '../tool-telemetry.js';

import { analyzePage } from '../../core/browser/page-analyzer.js';
import { scanAccessibility } from '../../core/browser/accessibility-scanner.js';
import { createAccessibilityRunner } from '../../core/browser/accessibility-runner.js';
import { scanPageState } from '../../core/browser/state-scanner.js';
import { collectNodeEvidence } from '../../core/browser/node-evidence-collector.js';
import { createStateAnalysisRunner } from '../../core/browser/state-analysis-runner.js';
import { runUsabilityTask } from '../../core/usability/task-runner.js';
import { runErrorRecovery } from '../../core/usability/error-recovery-analyzer.js';
import { createUsabilityExecutionRunner } from '../../core/usability/usability-execution-runner.js';
import { join } from 'node:path';
import { createPlannedWalkthroughDriver } from './walkthrough-tools.js';
export function registerExecutionTools(server) {
    const deps={launch:o=>chromium.launch(o),writeJsonAtomic,reportsRoot:DEFAULT_STORAGE_ROOT};
    const usability=createUsabilityExecutionRunner({...deps,runUsabilityTask,runErrorRecovery});
    const automatedRunners={
        webTask:createWebTaskRunner(deps),
        analyze_page:createPageRunner({...deps,analyzePage}),
        scan_accessibility:createAccessibilityRunner({...deps,scanAccessibility,reportsRoot:join(DEFAULT_STORAGE_ROOT,'mcp-accessibility')}),
        scan_accessibility_states:createStateAnalysisRunner({...deps,scanPageState,collectNodeEvidence}),
        run_usability_tasks:a=>usability('tasks',a),
        analyze_error_recovery:a=>usability('recovery',a)
    };
    const runKeyboard=createKeyboardRunner({launch:o=>chromium.launch(o),writeJsonAtomic,traceKeyboard,probeKeyboardActivation,reportsRoot:DEFAULT_STORAGE_ROOT});
    const run=createPlanExecution({storageRoot:DEFAULT_STORAGE_ROOT,loadPlan,loadApproval,verifyApproval,startExecution,loadExecution,finishExecution,saveEvidence,verifyEvidence,validateExecution:e=>TestExecutionSchema.parse(e),validateResultsAgainstPlan,writeJsonAtomic,hashObject,requireExecutionDirectory,requireDirectory,requireRegularFile,assertExecutionUnsealed,runKeyboard,automatedRunners,walkthrough:createPlannedWalkthroughDriver({reportsDirectory:join(DEFAULT_STORAGE_ROOT,'mcp-planned-walkthrough')})});
    const planId=z.string().regex(/^PLAN-\d{3,}$/).max(64);
    const executionId=z.uuid();
    const planned={executionId,testCaseId:z.string().regex(/^(ACC|USA)-\d{3,}$/).max(64),sessionId:z.uuid()};
    const tools=[
        ['get_test_plan','Consultar plan y aprobación','Consulta alcance, hash, casos, contratos de oráculo y aprobación vigente. No aprueba ni ejecuta.',z.object({planId}).strict(),run.getPlan],
        ['start_test_execution','Iniciar corrida aprobada','Verifica la aprobación humana del hash indicado y los oráculos de los planes estructurados; crea una corrida. No ejecuta casos.',z.object({planId,planHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),run.start],
        ['execute_test_case','Ejecutar caso aprobado','Ejecuta un caso pendiente usando exclusivamente sus parámetros aprobados. Incluye operaciones históricas y tareas declarativas WEB_UI_ASSERTIONS aprobadas; recorrido planificado AI_ASSISTED solo histórico. Para este último continuar con las herramientas planned_walkthrough. Sin oráculo concluyente, INCONCLUSIVE. No recibe resultados ni rutas.',z.object({executionId,testCaseId:z.string().regex(/^(ACC|USA)-\d{3,}$/).max(64)}).strict(),run.execute],
        ['interact_planned_walkthrough','Interactuar en recorrido planificado','Selecciona una acción a partir de la observación vigente; exige vínculo con caso y aprobación.',z.object({...planned,observationId:z.uuid(),controlId:z.string().regex(/^C\d+$/),action:z.enum(['click','fill']),rationale:z.string().trim().min(1).max(350),value:z.string().max(120).optional()}).strict(),run.interactPlanned],
        ['verify_planned_walkthrough','Verificar objetivo planificado','Consulta el verificador independiente sin finalizar el caso.',z.object(planned).strict(),run.verifyPlanned],
        ['finish_planned_walkthrough','Cerrar recorrido y registrar resultado','Verifica de nuevo, cierra y conserva evidencia de la sesión vinculada. No acepta veredictos del modelo.',z.object(planned).strict(),run.finishPlanned],
        ['abort_planned_walkthrough','Interrumpir recorrido planificado','Cierra la sesión activa sin emitir veredicto positivo o negativo; conserva estado INCONCLUSIVE.',z.object(planned).strict(),run.abortPlanned],
        ['get_execution_status','Consultar progreso de corrida','Recupera estados y referencias verificadas de evidencia. No ejecuta pruebas.',z.object({executionId}).strict(),run.status],
        ['finish_test_execution','Finalizar corrida','Finaliza resultados; casos pendientes se bloquean y la corrida queda INTERRUPTED. No sella ni declara cumplimiento.',z.object({executionId}).strict(),run.finish]
    ];
    // Fase 1: telemetría transversal en la frontera. El registrador valida el
    // inputSchema con safeParse ANTES del handler, por lo que captura también el
    // rechazo de argumentos (Zod) como evento VALIDATION — cerrando el punto ciego
    // en que el framework rechazaba antes sin registro. No altera el comportamiento
    // ni los veredictos; preserva el tipo de error PLAN_EXECUTION_ERROR. Best-effort,
    // separado del registro sellado (reports/telemetry/).
    const telemetry=createTelemetry({storageRoot:DEFAULT_STORAGE_ROOT});
    const instrument=createInstrumentedRegistrar(server,telemetry,{defaultErrorType:'PLAN_EXECUTION_ERROR'});
    for(const [name,title,description,inputSchema,fn] of tools) instrument(name,{title,description,inputSchema},fn);
}
