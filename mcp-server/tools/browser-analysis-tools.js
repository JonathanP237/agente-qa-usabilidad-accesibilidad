import { chromium } from 'playwright';
import * as z from 'zod/v4';
import { analyzePage } from '../../core/browser/page-analyzer.js';
import { traceKeyboard, probeKeyboardActivation } from '../../core/browser/keyboard-analyzer.js';
import { writeJsonAtomic } from '../../core/storage/json-storage.js';
import { createPageRunner, createKeyboardRunner } from '../../core/browser/browser-analysis-runner.js';
import { createTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { createInstrumentedRegistrar } from '../tool-telemetry.js';
import { DEFAULT_STORAGE_ROOT } from '../../core/storage/plan-store.js';

export function registerBrowserAnalysisTools(server){
    const deps={launch:options=>chromium.launch(options),writeJsonAtomic};
    const telemetry=createTelemetry({storageRoot:DEFAULT_STORAGE_ROOT});
    const instrument=createInstrumentedRegistrar(server,telemetry,{layer:'BROWSER_RUNNER',errorPayload:message=>({status:'ERROR',error:String(message)})});
    const tools=[
        ['analyze_page','Analizar estructura de página','Inspecciona el DOM y representación ARIA del estado inicial de UXA Store o una URL local autorizada. Devuelve inventario resumido, candidatos a revisión, ruta del informe y para WEB una muestra de elementos y campos observados para diseñar pruebas. No confirma infracciones WCAG.',createPageRunner({...deps,analyzePage})],
        ['analyze_keyboard','Analizar navegación mediante teclado','Ejecuta Tab, Shift+Tab y activaciones Enter y Space del botón de teclado mecánico en cuatro contextos independientes. Devuelve métricas, estados y evidencias. ANALYZED significa operaciones completadas, no conformidad WCAG. PARTIAL indica errores en algunas operaciones.',createKeyboardRunner({...deps,traceKeyboard,probeKeyboardActivation})]
    ];
    for(const [name,title,description,run] of tools){
        instrument(name,{title,description,inputSchema:z.object({version:name==='analyze_page'?z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/):z.enum(['1.0.0','1.0.1']),...(name==='analyze_page'?{targetUrl:z.string().max(500).optional()}:{}),device:z.enum(['desktop','mobile']),headed:z.boolean().optional()}).strict()},run,{resultStatusError:true,layer:'BROWSER_RUNNER'});
    }
}
