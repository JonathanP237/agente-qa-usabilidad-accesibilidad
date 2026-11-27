// Fase 1 — Arnés de REPRODUCCIÓN DINÁMICA instrumentado (diagnóstico, no producción).
//
// Construye el motor de ejecución con EXACTAMENTE las mismas dependencias que el
// servidor MCP (core/execution + runners Playwright reales) y ejecuta el flujo
// completo de una corrida (start -> execute por caso -> finish) contra un SUT en
// línea, repitiéndolo N veces. Cada invocación se envuelve con telemetría
// (core/telemetry) para capturar intentos, errores, categoría, capa y duración,
// incluyendo errores que ocurren ANTES de persistir el veredicto del caso.
//
// No modifica el SUT ni el código de producción. No altera veredictos: solo
// observa y registra. Uso:
//   node scripts/diagnostics/reproduce-execution.js <PLAN-id> <repeticiones>
//
// Nota de alcance: reproduce el flujo del MOTOR y los runners, que es la capa
// instrumentable desde el repositorio. La capa de interpretación del agente IA y
// la validación de argumentos del framework MCP NO son reproducibles desde aquí
// (ver limitaciones en el informe de Fase 1); este arnés invoca el motor con
// argumentos ya bien formados, equivalentes a los que produciría el agente.

import { chromium } from 'playwright';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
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
import { createTelemetry, classifyError } from '../../core/telemetry/operation-telemetry.js';
import { randomUUID } from 'node:crypto';

const planId = process.argv[2];
const repeats = Number(process.argv[3] ?? 5);
if (!/^PLAN-\d{3,}$/.test(planId ?? '')) { console.error('Uso: node scripts/diagnostics/reproduce-execution.js <PLAN-id> <repeticiones>'); process.exit(2); }

const telemetry = createTelemetry({ storageRoot: DEFAULT_STORAGE_ROOT });

function buildEngine() {
    const deps = { launch: o => chromium.launch(o), writeJsonAtomic, reportsRoot: DEFAULT_STORAGE_ROOT };
    const usability = createUsabilityExecutionRunner({ ...deps, runUsabilityTask, runErrorRecovery });
    const automatedRunners = {
        webTask: createWebTaskRunner(deps),
        analyze_page: createPageRunner({ ...deps, analyzePage }),
        scan_accessibility: createAccessibilityRunner({ ...deps, scanAccessibility, reportsRoot: join(DEFAULT_STORAGE_ROOT, 'mcp-accessibility') }),
        scan_accessibility_states: createStateAnalysisRunner({ ...deps, scanPageState, collectNodeEvidence }),
        run_usability_tasks: a => usability('tasks', a),
        analyze_error_recovery: a => usability('recovery', a)
    };
    const runKeyboard = createKeyboardRunner({ launch: o => chromium.launch(o), writeJsonAtomic, traceKeyboard, probeKeyboardActivation, reportsRoot: DEFAULT_STORAGE_ROOT });
    return createPlanExecution({ storageRoot: DEFAULT_STORAGE_ROOT, loadPlan, loadApproval, verifyApproval, startExecution, loadExecution, finishExecution, saveEvidence, verifyEvidence, validateExecution: e => TestExecutionSchema.parse(e), validateResultsAgainstPlan, writeJsonAtomic, hashObject, requireExecutionDirectory, requireDirectory, requireRegularFile, assertExecutionUnsealed, runKeyboard, automatedRunners });
}

// Envuelve una invocación del motor con telemetría de intento (STARTED/SUCCEEDED/FAILED).
async function instrument({ correlationId, executionId, testCaseId, tool, layer, attempt }, fn) {
    const start = performance.now();
    await telemetry.record({ correlationId, executionId, testCaseId, tool, layer, attempt, invocationStatus: 'STARTED' });
    try {
        const result = await fn();
        await telemetry.record({ correlationId, executionId, testCaseId, tool, layer, attempt, invocationStatus: 'SUCCEEDED', durationMs: performance.now() - start });
        return { ok: true, result };
    } catch (e) {
        const message = String(e?.message ?? e);
        await telemetry.record({ correlationId, executionId, testCaseId, tool, layer, attempt, invocationStatus: 'FAILED', message, errorCategory: classifyError(message), durationMs: performance.now() - start });
        return { ok: false, error: message };
    }
}

async function runOnce(iteration) {
    const engine = buildEngine();
    const corr = randomUUID();
    const { plan, planHash } = await loadPlan(planId, DEFAULT_STORAGE_ROOT);
    const cases = plan.testCases.map(c => c.id);
    const started = await instrument({ correlationId: corr, tool: 'start_test_execution', layer: 'EXECUTION_ENGINE', attempt: 1 }, () => engine.start({ planId, planHash }));
    if (!started.ok) { console.log(`[iter ${iteration}] start FAILED: ${started.error}`); return { iteration, startError: started.error }; }
    const executionId = started.result.executionId;
    const perCase = {};
    for (const testCaseId of cases) {
        // Un único intento por caso: el motor actual no reintenta. La telemetría
        // registra el resultado tal cual, sin alterar el veredicto.
        const r = await instrument({ correlationId: corr, executionId, testCaseId, tool: 'execute_test_case', layer: 'EXECUTION_ENGINE', attempt: 1 }, () => engine.execute({ executionId, testCaseId }));
        perCase[testCaseId] = r.ok ? r.result.result.status : `INVOKE_ERROR:${r.error}`;
    }
    const finished = await instrument({ correlationId: corr, executionId, tool: 'finish_test_execution', layer: 'EXECUTION_ENGINE', attempt: 1 }, () => engine.finish({ executionId }));
    const summary = { iteration, executionId, status: finished.ok ? finished.result.status : `FINISH_ERROR:${finished.error}`, counts: finished.ok ? finished.result.counts : null, perCase };
    console.log(`[iter ${iteration}] exec=${executionId.slice(0, 8)} status=${summary.status} counts=${JSON.stringify(summary.counts)}`);
    return summary;
}

const results = [];
for (let i = 1; i <= repeats; i++) {
    try { results.push(await runOnce(i)); }
    catch (e) { console.log(`[iter ${i}] UNCAUGHT: ${String(e?.message ?? e)}`); results.push({ iteration: i, uncaught: String(e?.message ?? e) }); }
}

// Resumen de consistencia de veredictos entre iteraciones equivalentes.
const vectors = results.filter(r => r.perCase).map(r => JSON.stringify(r.perCase));
const consistent = vectors.length > 0 && new Set(vectors).size === 1;
console.log('\n=== RESUMEN REPRODUCCIÓN ===');
console.log(`Iteraciones: ${results.length} | Consistencia de veredictos entre iteraciones: ${consistent ? 'CONSISTENTE' : 'VARIABLE'}`);
console.log(`Telemetría: ${telemetry.filePath}`);
process.exit(0);
