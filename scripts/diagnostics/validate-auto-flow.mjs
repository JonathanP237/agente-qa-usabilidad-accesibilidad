// Validación integral del flujo AUTOMÁTICO (Bloques 2 y 3), sin triage ni cierre manual.
// Ejecuta un plan aprobado existente, consolida defectos automáticamente, cierra
// documentalmente de forma automática y genera informes CLIENT y TECHNICAL.
// Uso: node scripts/diagnostics/validate-auto-flow.mjs <PLAN-id>
import { chromium } from 'playwright';
import { join } from 'node:path';
import { createWebTaskRunner } from '../../core/execution/web-task.js';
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
import { createUsabilityExecutionRunner } from '../../core/usability/usability-execution-runner.js';
import { runUsabilityTask } from '../../core/usability/task-runner.js';
import { runErrorRecovery } from '../../core/usability/error-recovery-analyzer.js';
import { analyzePage } from '../../core/browser/page-analyzer.js';
import { scanAccessibility } from '../../core/browser/accessibility-scanner.js';
import { createAccessibilityRunner } from '../../core/browser/accessibility-runner.js';
import { scanPageState } from '../../core/browser/state-scanner.js';
import { collectNodeEvidence } from '../../core/browser/node-evidence-collector.js';
import { createStateAnalysisRunner } from '../../core/browser/state-analysis-runner.js';
import { createAutoConsolidationService } from '../../core/defects/auto-consolidation-service.js';
import { createClosureService } from '../../core/closure/closure-service.js';
import { createReportingRunner } from '../../core/reporting/reporting.js';

const planId = process.argv[2];
function engine() {
    const deps = { launch: o => chromium.launch(o), writeJsonAtomic, reportsRoot: DEFAULT_STORAGE_ROOT };
    const usability = createUsabilityExecutionRunner({ ...deps, runUsabilityTask, runErrorRecovery });
    const automatedRunners = { webTask: createWebTaskRunner(deps), analyze_page: createPageRunner({ ...deps, analyzePage }), scan_accessibility: createAccessibilityRunner({ ...deps, scanAccessibility, reportsRoot: join(DEFAULT_STORAGE_ROOT, 'mcp-accessibility') }), scan_accessibility_states: createStateAnalysisRunner({ ...deps, scanPageState, collectNodeEvidence }), run_usability_tasks: a => usability('tasks', a), analyze_error_recovery: a => usability('recovery', a) };
    const runKeyboard = createKeyboardRunner({ launch: o => chromium.launch(o), writeJsonAtomic, traceKeyboard, probeKeyboardActivation, reportsRoot: DEFAULT_STORAGE_ROOT });
    return createPlanExecution({ storageRoot: DEFAULT_STORAGE_ROOT, loadPlan, loadApproval, verifyApproval, startExecution, loadExecution, finishExecution, saveEvidence, verifyEvidence, validateExecution: e => TestExecutionSchema.parse(e), validateResultsAgainstPlan, writeJsonAtomic, hashObject, requireExecutionDirectory, requireDirectory, requireRegularFile, assertExecutionUnsealed, runKeyboard, automatedRunners });
}

const { plan, planHash } = await loadPlan(planId, DEFAULT_STORAGE_ROOT);
const run = engine();
const started = await run.start({ planId, planHash });
const executionId = started.executionId;
for (const c of plan.testCases) await run.execute({ executionId, testCaseId: c.id });
const finished = await run.finish({ executionId });
console.log(`Ejecución: ${finished.status} counts=${JSON.stringify(finished.counts)}`);

// Consolidación automática de defectos (sin triage manual).
const auto = createAutoConsolidationService(DEFAULT_STORAGE_ROOT);
const consolidated = await auto.consolidate({ executionId });
console.log(`Defectos únicos consolidados: ${consolidated.uniqueDefectCount}`);
for (const d of consolidated.defects) console.log(`  ${d.id} ${d.severity}/${d.priority} ${d.title} casos=${d.testCaseIds.join(',')} métodos=${d.detectionMethods.join(',')} resol=${d.devices.join(',')}`);

// Cierre documental automático (sin pnpm close:execution).
const closure = createClosureService(DEFAULT_STORAGE_ROOT);
const evaluation = await closure.evaluate({ executionId });
console.log(`Criterios de salida: ${evaluation.criteriaStatus} | elegible=${evaluation.closureEligible} | recomendación=${evaluation.releaseRecommendation}`);
const sealed = await closure.autoSeal({ executionId });
console.log(`Cierre automático: ${sealed.status}`);
const verified = await closure.verify({ executionId });
console.log(`Verificación de integridad: valid=${verified.valid} status=${verified.status}`);

// Informes CLIENT y TECHNICAL (sin aprobación manual).
const reporting = createReportingRunner({ verify: closure.verify, requireExecutionDirectory: id => requireExecutionDirectory(id, DEFAULT_STORAGE_ROOT), storageRoot: DEFAULT_STORAGE_ROOT });
const client = await reporting.generate({ executionId, reportMode: 'CLIENT' });
const technical = await reporting.generate({ executionId, reportMode: 'TECHNICAL' });
console.log(`Informe CLIENT: ${client.directory}`);
console.log(`Informe TECHNICAL: ${technical.directory}`);
console.log(`executionId=${executionId}`);
process.exit(0);
