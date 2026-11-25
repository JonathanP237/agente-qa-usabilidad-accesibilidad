
import * as z from "zod/v4";

import { join } from "node:path";

import { lstat } from "node:fs/promises";

import {
    DefectSchema
} from "../schemas/defect.js";

import {
    DEFAULT_STORAGE_ROOT
} from "./plan-store.js";

import {
    loadExecution
} from "./execution-store.js";

import {
    requireExecutionDirectory,
    readRegularJson
} from "./execution-paths.js";

import {
    writeJsonAtomic
} from "./json-storage.js";


const DefectsSchema = z.array(DefectSchema);


// Impide modificar una corrida que ya fue sellada.

export async function assertExecutionUnsealed(directory) {

    const manifestPath = join(
        directory,
        "integrity.json"
    );

    try {

        await lstat(manifestPath);

    } catch (error) {

        if (error.code === "ENOENT") {

            return;

        }

        throw error;

    }

    throw new Error(
        "La corrida ya está sellada"
    );

}


// El registro de triage v1 es independiente del registro histórico. No mezclar.
export async function assertNoTriageRegistry(directory) {
    for (const name of ['defect-triage-proposal.json', 'defect-triage-review.json', '.defect-triage-lock']) {
        try { await lstat(join(directory, name)); }
        catch (error) { if (error.code === 'ENOENT') continue; throw error; }
        throw new Error('Registro de triage v1 presente; usar herramientas de fase 13. Usar cierre documental v2 de fase 14; no usar sellado histórico.');
    }
}


// Normaliza una URL para comparar el alcance.

function normalizeUrl(value, baseUrl) {

    const url = new URL(value, baseUrl);

    if (url.username || url.password) {

        throw new Error(
            "No se permiten credenciales en la URL"
        );

    }

    url.hash = "";

    return url.href;

}


// Comprueba que una página pertenece al alcance.

function isPageInScope(pageUrl, scope) {

    const base = new URL(scope.baseUrl);

    const page = new URL(pageUrl);

    if (page.origin !== base.origin) {

        return false;

    }

    const target = normalizeUrl(
        pageUrl,
        scope.baseUrl
    );

    const included = scope.includedPages.some(

        value => normalizeUrl(
            value,
            scope.baseUrl
        ) === target

    );

    const excluded = scope.excludedPages.some(

        value => normalizeUrl(
            value,
            scope.baseUrl
        ) === target

    );

    return included && !excluded;

}


// Verifica la relación de los defectos con la corrida.

export function validateDefectsAgainstRun(
    input,
    run
) {

    const defects = DefectsSchema.parse(input);

    const { plan, execution } = run;

    if (execution.status === "RUNNING") {

        throw new Error(
            "La corrida debe finalizar antes de registrar defectos"
        );

    }

    const cases = new Map(

        plan.testCases.map(
            item => [item.id, item]
        )

    );

    const results = new Map(

        execution.results.map(
            item => [item.testCaseId, item]
        )

    );

    const evidences = new Map(

        execution.evidences.map(
            item => [item.id, item]
        )

    );

    const criteria = new Map(

        plan.qualityCriteria.map(
            item => [item.id, item]
        )

    );

    const defectIds = new Set();

    for (const defect of defects) {

        if (defectIds.has(defect.id)) {

            throw new Error(
                `Identificador de defecto duplicado: ${defect.id}`
            );

        }

        defectIds.add(defect.id);

        if (defect.executionId !== execution.id) {

            throw new Error(
                "El defecto pertenece a otra corrida"
            );

        }

        if (!isPageInScope(defect.pageUrl, plan.scope)) {

            throw new Error(
                "La página del defecto está fuera del alcance"
            );

        }

        if (
            Date.parse(defect.detectedAt) <
            Date.parse(execution.startedAt)
        ) {

            throw new Error(
                "El defecto fue registrado antes del inicio de la corrida"
            );

        }

        const relatedCriteria = new Set();

        for (const caseId of defect.testCaseIds) {

            const testCase = cases.get(caseId);

            const result = results.get(caseId);

            if (!testCase || !result) {

                throw new Error(
                    `El caso ${caseId} no pertenece a la corrida`
                );

            }

            if (result.status !== "FAILED") {

                throw new Error(
                    `El caso ${caseId} no tiene un resultado FAILED`
                );

            }

            if (testCase.type !== defect.type) {

                throw new Error(
                    "El tipo de defecto no coincide con el caso"
                );

            }

            for (const criterionId of testCase.criterionIds) {

                relatedCriteria.add(criterionId);

            }

            if (!defect.criterionIds.some(
                id => testCase.criterionIds.includes(id)
            )) {

                throw new Error(
                    "El caso no tiene criterios relacionados con el defecto"
                );

            }

        }

        for (const criterionId of defect.criterionIds) {

            const criterion = criteria.get(criterionId);

            if (
                !criterion ||
                !relatedCriteria.has(criterionId) ||
                criterion.category !== defect.type
            ) {

                throw new Error(
                    `Criterio no relacionado: ${criterionId}`
                );

            }

        }

        const supportedCases = new Set();

        for (const evidenceId of defect.evidenceIds) {

            const evidence = evidences.get(evidenceId);

            if (!evidence) {

                throw new Error(
                    `La evidencia ${evidenceId} no existe en la corrida`
                );

            }

            if (!defect.testCaseIds.includes(
                evidence.testCaseId
            )) {

                throw new Error(
                    "La evidencia pertenece a un caso no relacionado"
                );

            }

            const result = results.get(
                evidence.testCaseId
            );

            if (!result.evidenceIds.includes(evidenceId)) {

                throw new Error(
                    "La evidencia no respalda el resultado asociado"
                );

            }

            supportedCases.add(evidence.testCaseId);

        }

        for (const caseId of defect.testCaseIds) {

            if (!supportedCases.has(caseId)) {

                throw new Error(
                    `El caso ${caseId} no tiene evidencia asociada al defecto`
                );

            }

        }

    }

    return defects;

}


// Valida y almacena el conjunto de defectos.

export async function saveDefects(
    executionId,
    input,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const run = await loadExecution(
        executionId,
        storageRoot
    );

    const defects = validateDefectsAgainstRun(
        input,
        run
    );

    const directory =
        await requireExecutionDirectory(
            executionId,
            storageRoot
        );

    await assertExecutionUnsealed(directory);
    await assertNoTriageRegistry(directory);

    await writeJsonAtomic(

        join(directory, "defects.json"),

        defects

    );

    return defects;

}


// Recupera y valida los defectos almacenados.

export async function loadDefects(
    executionId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const run = await loadExecution(
        executionId,
        storageRoot
    );

    const directory =
        await requireExecutionDirectory(
            executionId,
            storageRoot
        );

    const defects = await readRegularJson(

        join(directory, "defects.json"),

        DefectsSchema

    );

    return validateDefectsAgainstRun(
        defects,
        run
    );

}
