// Servicio de consolidación automática de defectos. Reutiliza el análisis de evidencias
// existente (collectAccessibility) igual que el servicio de triage, sin tocarlo.
import { createExecutionAnalysis } from '../execution/execution-analysis.js';
import { DEFAULT_STORAGE_ROOT } from '../storage/plan-store.js';
import { loadExecution } from '../storage/execution-store.js';
import { verifyEvidence } from '../storage/evidence-store.js';
import { requireExecutionDirectory, requireRegularFile, requireDirectory } from '../storage/execution-paths.js';
import { writeJsonAtomic } from '../storage/json-storage.js';
import { hashObject } from '../utils/hash.js';
import { consolidateFindings } from '../analysis/finding-consolidator.js';
import { createAutoConsolidationRunner } from './auto-consolidation-runner.js';

export function createAutoConsolidationService(storageRoot = DEFAULT_STORAGE_ROOT) {
    const analysis = createExecutionAnalysis({ storageRoot, loadExecution, verifyEvidence, requireExecutionDirectory, requireRegularFile, requireDirectory, writeJsonAtomic, hashObject, consolidateFindings });
    return createAutoConsolidationRunner({ collectAccessibility: analysis.collectAccessibility });
}
