// Bloque 3 (corrección) — Persistencia del análisis de calidad asistido por IA.
//
// El análisis interpretativo generado por el agente se VALIDA (quality-analysis.js) y se
// PERSISTE como registro DERIVADO y VERSIONADO, vinculado al hash de la ejecución sellada.
// NO forma parte del sello v2 y NO se escribe dentro del directorio de la corrida (su
// inventario de cierre es estricto): se guarda en un árbol hermano,
// <storageRoot>/quality-analysis/<executionId>/quality-analysis.json. Al generar el informe
// CLIENT se carga solo si su executionHash coincide con el de la ejecución vigente; si no
// coincide o no existe, el informe usa el mecanismo determinista de contingencia.

import { join } from 'node:path';
import { lstat, readFile } from 'node:fs/promises';
import { writeJsonAtomic } from '../storage/json-storage.js';

const FILE = 'quality-analysis.json';

export function qualityAnalysisPath(storageRoot, executionId) {
    return join(storageRoot, 'quality-analysis', executionId, FILE);
}

// Persiste (de forma atómica) el análisis validado vinculado al hash de ejecución.
export async function saveQualityAnalysis(storageRoot, { executionId, executionHash, manifestHash, analysis }) {
    if (!executionHash) throw new Error('Falta el hash de ejecución para vincular el análisis');
    const payload = {
        type: 'QUALITY_ANALYSIS_RECORD',
        formatVersion: 1,
        executionId,
        executionHash,
        manifestHash: manifestHash ?? null,
        analysis,
        persistedAt: new Date().toISOString()
    };
    const path = await writeJsonAtomic(qualityAnalysisPath(storageRoot, executionId), payload);
    return { path, executionHash, persistedAt: payload.persistedAt };
}

// Carga el análisis si existe y su executionHash coincide con el esperado. Devuelve null
// (contingencia determinista) si falta o no corresponde a esta ejecución.
export async function loadQualityAnalysis(storageRoot, executionId, expectedExecutionHash) {
    const path = qualityAnalysisPath(storageRoot, executionId);
    let info;
    try { info = await lstat(path); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    if (!info.isFile() || info.isSymbolicLink() || info.size > 2 * 1024 * 1024) return null;
    let record;
    try { record = JSON.parse(await readFile(path, 'utf8')); } catch { return null; }
    if (record?.type !== 'QUALITY_ANALYSIS_RECORD') return null;
    if (expectedExecutionHash && record.executionHash !== expectedExecutionHash) return null;
    return record.analysis ?? null;
}
