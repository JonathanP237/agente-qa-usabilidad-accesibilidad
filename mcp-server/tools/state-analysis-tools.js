import { chromium } from 'playwright';
import * as z from 'zod/v4';
import { scanPageState } from '../../core/browser/state-scanner.js';
import { collectNodeEvidence } from '../../core/browser/node-evidence-collector.js';
import { writeJsonAtomic } from '../../core/storage/json-storage.js';
import { createStateAnalysisRunner } from '../../core/browser/state-analysis-runner.js';
import { createTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { createInstrumentedRegistrar } from '../tool-telemetry.js';
import { DEFAULT_STORAGE_ROOT } from '../../core/storage/plan-store.js';

export function registerStateAnalysisTools(server){
    const run=createStateAnalysisRunner({launch:options=>chromium.launch(options),scanPageState,collectNodeEvidence,writeJsonAtomic});
    const unique=values=>new Set(values).size===values.length;
    const telemetry=createTelemetry({storageRoot:DEFAULT_STORAGE_ROOT});
    const instrument=createInstrumentedRegistrar(server,telemetry,{layer:'BROWSER_RUNNER',errorPayload:message=>({status:'ERROR',error:String(message)})});
    instrument('scan_accessibility_states',{
        title:'Escanear estados dinámicos de accesibilidad',
        description:'Evalúa con axe-core los escenarios y resoluciones seleccionados del laboratorio. Cada escenario se prepara y verifica en un contexto independiente. Devuelve cobertura y métricas, no conformidad WCAG. Capturas de nodos opcionales. No acepta URLs ni selectores arbitrarios.',
        inputSchema:z.object({versions:z.array(z.enum(['1.0.0','1.0.1'])).min(1).max(2).refine(unique),devices:z.array(z.enum(['desktop','mobile'])).min(1).max(2).refine(unique),scenarios:z.array(z.enum(['INITIAL','SEARCH','EMPTY_SEARCH','CART','INVALID_FORM','SUCCESS'])).min(1).max(6).refine(unique),headed:z.boolean().optional(),collectEvidence:z.boolean().optional()}).strict()
    },run,{resultStatusError:true,layer:'BROWSER_RUNNER'});
}
