// Bloque 3 (corrección) — Herramientas MCP del análisis de calidad asistido por IA.
//
// prepare_quality_analysis: devuelve el contexto estructurado de una ejecución sellada para
//   que el agente produzca una interpretación contextual (sin cambiar veredictos ni métricas).
// submit_quality_analysis: valida y persiste esa interpretación como registro derivado
//   vinculado al hash de la ejecución; el informe CLIENT la usa automáticamente después.
// No solicita aprobación humana adicional. No introduce IA externa ni dependencias de pago.
import * as z from 'zod/v4';
import { DEFAULT_STORAGE_ROOT } from '../../core/storage/plan-store.js';
import { createQualityAnalysisService } from '../../core/reporting/quality-analysis-service.js';
import { createTelemetry } from '../../core/telemetry/operation-telemetry.js';
import { createInstrumentedRegistrar } from '../tool-telemetry.js';

const REQ_VERDICTS = ['PASSED', 'FAILED', 'PARTIAL', 'NOT_EVALUATED'];
const analysisSchema = z.object({
    requirements: z.array(z.object({
        requirementId: z.string(),
        verdict: z.enum(REQ_VERDICTS),
        justification: z.string().min(1).max(4000)
    })),
    criteria: z.array(z.object({
        criterionId: z.string(),
        explanation: z.string().min(1).max(4000)
    })).optional(),
    defects: z.array(z.object({
        defectId: z.string(),
        analysis: z.string().min(1).max(2000)
    })).optional(),
    risks: z.array(z.string().min(1).max(1000)).optional(),
    executiveSummary: z.string().min(1).max(4000),
    releaseRecommendation: z.string().min(1).max(64),
    releaseJustification: z.string().min(1).max(4000),
    conclusions: z.array(z.string().min(1).max(1000)).min(1)
}).strict();

export function registerQualityAnalysisTools(server, service = createQualityAnalysisService()) {
    const telemetry = createTelemetry({ storageRoot: DEFAULT_STORAGE_ROOT });
    const instrument = createInstrumentedRegistrar(server, telemetry, { defaultErrorType: 'QUALITY_ANALYSIS_ERROR', layer: 'ANALYSIS', toStderr: false });
    instrument('prepare_quality_analysis', {
        title: 'Preparar contexto de análisis de calidad',
        description: 'Devuelve el contexto estructurado de una ejecución sellada (requisitos, casos, resultados esperados y observados, evidencias, reglas evaluadas, criterios asociados, defectos consolidados, métricas, criterios de salida y limitaciones) para que el agente produzca una interpretación. No ejecuta pruebas, no cambia veredictos ni métricas.',
        inputSchema: z.object({ executionId: z.uuid() }).strict()
    }, service.prepare);
    instrument('submit_quality_analysis', {
        title: 'Validar y persistir el análisis de calidad',
        description: 'Valida la interpretación del agente contra el contexto determinista (no puede cambiar veredictos, métricas ni inventar entidades) y la persiste como registro derivado vinculado al hash de la ejecución, fuera del sello. El informe CLIENT la usa automáticamente. No solicita aprobación humana adicional.',
        inputSchema: z.object({ executionId: z.uuid(), analysis: analysisSchema }).strict()
    }, service.submit);
}
