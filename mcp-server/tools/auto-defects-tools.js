// Bloque 2.2 — Herramienta MCP de consolidación automática de defectos (flujo nuevo).
// Tras finalizar la ejecución, reconstruye los hallazgos de las evidencias verificadas
// y produce defectos lógicos únicos auto-clasificados, sin triage manual. Instrumentada
// con el registrador transversal existente.
import * as z from 'zod/v4';
import { createAutoConsolidationService } from '../../core/defects/auto-consolidation-service.js';
import { createTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { createInstrumentedRegistrar } from '../tool-telemetry.js';
import { DEFAULT_STORAGE_ROOT } from '../../core/storage/plan-store.js';

export function registerAutoDefectsTools(server, service = createAutoConsolidationService()) {
    const telemetry = createTelemetry({ storageRoot: DEFAULT_STORAGE_ROOT });
    const instrument = createInstrumentedRegistrar(server, telemetry, { defaultErrorType: 'AUTO_DEFECT_CONSOLIDATION_ERROR', layer: 'ANALYSIS', toStderr: false });
    const inputSchema = z.object({ executionId: z.uuid() }).strict();
    instrument('consolidate_execution_defects', {
        title: 'Consolidar defectos automáticamente',
        description: 'Reconstruye los hallazgos desde las evidencias verificadas de una corrida finalizada y produce defectos lógicos únicos, auto-clasificados por severidad, prioridad, impacto y recomendación, sin revisión humana obligatoria. Un mismo problema detectado por varias herramientas, casos o resoluciones se registra una sola vez. No confirma defectos ni modifica veredictos. Persiste auto-defects.json, independiente de los registros históricos.',
        inputSchema
    }, service.consolidate);
    instrument('get_execution_defects_auto', {
        title: 'Consultar defectos consolidados automáticamente',
        description: 'Devuelve los defectos lógicos únicos consolidados automáticamente para una corrida finalizada, reconstruidos de la evidencia verificada. Clasificación automática, no confirmación humana.',
        inputSchema
    }, service.get);
}
