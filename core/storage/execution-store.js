
import { join } from "node:path";

import { randomUUID } from "node:crypto";

import { mkdir } from "node:fs/promises";

import {
    TestExecutionSchema
} from "../schemas/test-execution.js";

import {
    TestResultSchema
} from "../schemas/test-result.js";

import {
    TestPlanSchema
} from "../schemas/test-plan.js";

import {
    ApprovalSchema
} from "../schemas/approval.js";

import {
    DEFAULT_STORAGE_ROOT
} from "./plan-store.js";

import {
    verifyApproval
} from "./approval-store.js";

import {
    hashObject
} from "../utils/hash.js";

import {
    writeJsonAtomic
} from "./json-storage.js";

import {
    getExecutionDirectory,
    requireDirectory,
    requireExecutionDirectory,
    readRegularJson
} from "./execution-paths.js";

import {
    loadEvidence,
    verifyEvidence
} from "./evidence-store.js";


// Comprueba que los resultados correspondan al plan.

export function validateResultsAgainstPlan(
    plan,
    results
) {

    const cases = new Map(
        plan.testCases.map(
            testCase => [testCase.id, testCase]
        )
    );

    const seen = new Set();

    for (const result of results) {

        const testCase = cases.get(
            result.testCaseId
        );

        if (!testCase) {

            throw new Error(
                `El caso ${result.testCaseId} no pertenece al plan`
            );

        }

        if (seen.has(result.testCaseId)) {

            throw new Error(
                "Existe un resultado duplicado"
            );

        }

        seen.add(result.testCaseId);

        if (
            result.executionMode !==
            testCase.executionMode
        ) {

            throw new Error(
                "La modalidad de ejecución no coincide con el plan"
            );

        }

    }

    if (seen.size !== cases.size) {

        throw new Error(
            "Deben registrarse todos los casos del plan"
        );

    }

}


// Comprueba la correspondencia de las instantáneas.

function validateSnapshots(
    execution,
    plan,
    approval
) {

    if (
        execution.planId !== plan.id ||
        approval.planId !== plan.id
    ) {

        throw new Error(
            "Las instantáneas pertenecen a otro plan"
        );

    }

    const actualHash = hashObject(plan);

    if (
        execution.planHash !== actualHash ||
        approval.planHash !== actualHash
    ) {

        throw new Error(
            "La instantánea del plan perdió su integridad"
        );

    }

    if (
        execution.productVersion !==
        plan.productVersion
    ) {

        throw new Error(
            "La versión del producto no coincide"
        );

    }

    if (
        new URL(execution.environment.baseUrl).href !==
        new URL(plan.scope.baseUrl).href
    ) {

        throw new Error(
            "El entorno no coincide con el alcance aprobado"
        );

    }

    validateResultsAgainstPlan(
        plan,
        execution.results
    );

}


// Inicia una corrida de un plan aprobado.

export async function startExecution(
    planId,
    environment,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const approved = await verifyApproval(
        planId,
        storageRoot
    );

    const execution = TestExecutionSchema.parse({

        id: randomUUID(),

        planId,

        planHash: approved.planHash,

        productVersion:
            approved.plan.productVersion,

        environment,

        status: "RUNNING",

        startedAt: new Date().toISOString(),

        results: approved.plan.testCases.map(
            testCase => ({

                testCaseId: testCase.id,

                executionMode:
                    testCase.executionMode,

                status: "DESIGNED",

                attempted: false,

                evidenceIds: []

            })
        ),

        evidences: []

    });

    validateSnapshots(
        execution,
        approved.plan,
        approved.approval
    );

    await mkdir(storageRoot, {
        recursive: true
    });

    await requireDirectory(storageRoot);

    const executionsRoot = join(
        storageRoot,
        "executions"
    );

    await mkdir(executionsRoot, {
        recursive: true
    });

    await requireDirectory(executionsRoot);

    const directory = getExecutionDirectory(
        execution.id,
        storageRoot
    );

    // No se reutiliza un directorio de otra corrida.

    await mkdir(directory);

    await mkdir(
        join(directory, "evidences")
    );

    await mkdir(
        join(directory, "evidence-records")
    );

    await writeJsonAtomic(

        join(directory, "plan.json"),

        approved.plan

    );

    await writeJsonAtomic(

        join(directory, "approval.json"),

        approved.approval

    );

    await writeJsonAtomic(

        join(directory, "execution.json"),

        execution

    );

    return execution;

}


// Recupera una corrida y verifica su integridad.

export async function loadExecution(
    executionId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const directory =
        await requireExecutionDirectory(
            executionId,
            storageRoot
        );

    const execution = await readRegularJson(

        join(directory, "execution.json"),

        TestExecutionSchema

    );

    if (execution.id !== executionId) {

        throw new Error(
            "La identidad de la corrida no coincide"
        );

    }

    const plan = await readRegularJson(

        join(directory, "plan.json"),

        TestPlanSchema

    );

    const approval = await readRegularJson(

        join(directory, "approval.json"),

        ApprovalSchema

    );

    validateSnapshots(
        execution,
        plan,
        approval
    );

    for (const evidence of execution.evidences) {

        await verifyEvidence(
            executionId,
            evidence,
            storageRoot
        );

    }

    return {
        execution,
        plan,
        approval
    };

}


// Finaliza una corrida y conserva sus resultados.

export async function finishExecution(
    executionId,
    inputResults,
    storageRoot = DEFAULT_STORAGE_ROOT,
    finalStatus = "COMPLETED"
) {

    if (
        !["COMPLETED", "INTERRUPTED"]
            .includes(finalStatus)
    ) {

        throw new Error(
            "Estado final de corrida inválido"
        );

    }

    const current = await loadExecution(
        executionId,
        storageRoot
    );

    if (
        current.execution.status !== "RUNNING"
    ) {

        throw new Error(
            "La corrida ya fue finalizada"
        );

    }

    if (!Array.isArray(inputResults)) {

        throw new TypeError(
            "Se esperaba un arreglo de resultados"
        );

    }

    const results = inputResults.map(
        result => TestResultSchema.parse(result)
    );

    validateResultsAgainstPlan(
        current.plan,
        results
    );

    const evidenceIds = new Set(

        results.flatMap(
            result => result.evidenceIds
        )

    );

    const evidences = [];

    for (const evidenceId of evidenceIds) {

        const stored = await loadEvidence(

            executionId,

            evidenceId,

            storageRoot

        );

        const verified = await verifyEvidence(

            executionId,

            stored,

            storageRoot

        );

        evidences.push(verified);

    }

    const finished = TestExecutionSchema.parse({

        ...current.execution,

        status: finalStatus,

        finishedAt: new Date().toISOString(),

        results,

        evidences

    });

    validateSnapshots(
        finished,
        current.plan,
        current.approval
    );

    const directory =
        await requireExecutionDirectory(
            executionId,
            storageRoot
        );

    await writeJsonAtomic(

        join(directory, "execution.json"),

        finished

    );

    return finished;

}
