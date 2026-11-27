// Bloque 3 (corrección) — Servicio del análisis de calidad asistido por IA.
//
// prepare: construye el contexto estructurado (requisitos, casos, resultados esperados y
//   observados, evidencias, reglas evaluadas, criterios asociados, defectos consolidados,
//   métricas, criterios de salida y limitaciones) a partir de la ejecución SELLADA y
//   verificada, reutilizando el snapshot del motor de informes. No ejecuta pruebas.
// submit: valida la interpretación del agente contra ese contexto (no puede cambiar
//   veredictos ni métricas, no inventa entidades) y la PERSISTE como registro derivado
//   vinculado al hash de ejecución, fuera del sello. No solicita aprobación humana.

import { createClosureService } from '../closure/closure-service.js';
import { createReportingRunner } from './reporting.js';
import { requireExecutionDirectory } from '../storage/execution-paths.js';
import { DEFAULT_STORAGE_ROOT } from '../storage/plan-store.js';
import { prepareQualityContext, validateQualityAnalysis } from './quality-analysis.js';
import { saveQualityAnalysis } from './quality-store.js';

export function createQualityAnalysisService({ storageRoot = DEFAULT_STORAGE_ROOT, verify = createClosureService().verify } = {}) {
    const runner = createReportingRunner({ verify, requireExecutionDirectory, storageRoot });

    async function prepare({ executionId }) {
        const report = await runner.snapshot(executionId);
        const context = prepareQualityContext(report);
        return context;
    }

    async function submit({ executionId, analysis }) {
        const report = await runner.snapshot(executionId);
        const context = prepareQualityContext(report);
        const validation = validateQualityAnalysis(context, analysis);
        const saved = await saveQualityAnalysis(storageRoot, {
            executionId,
            executionHash: context.executionHash,
            manifestHash: report.manifestHash,
            analysis: validation.analysis
        });
        return {
            type: 'QUALITY_ANALYSIS_PERSISTED',
            status: validation.status,
            executionId,
            executionHash: context.executionHash,
            coveredRequirements: validation.coveredRequirements,
            coveredCriteria: validation.coveredCriteria,
            coveredDefects: validation.coveredDefects,
            coveredRisks: validation.coveredRisks,
            semanticAccuracyVerified: validation.semanticAccuracyVerified,
            path: saved.path,
            persistedAt: saved.persistedAt,
            limitations: validation.limitations
        };
    }

    return { prepare, submit };
}
