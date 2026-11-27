import {DEFAULT_STORAGE_ROOT} from '../storage/plan-store.js';
import {loadExecution} from '../storage/execution-store.js';
import {requireExecutionDirectory} from '../storage/execution-paths.js';
import {createDefectTriageService} from '../defects/triage-service.js';
import {createAutoConsolidationService} from '../defects/auto-consolidation-service.js';
import {createClosureRunner} from './closure-runner.js';
export function createClosureService(root=DEFAULT_STORAGE_ROOT){return createClosureRunner({loadExecution:id=>loadExecution(id,root),requireExecutionDirectory:id=>requireExecutionDirectory(id,root),triage:createDefectTriageService(root),autoConsolidation:createAutoConsolidationService(root)});}
