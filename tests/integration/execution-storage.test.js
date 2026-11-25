
import {
    saveDefects,
    loadDefects
} from "../../core/storage/defect-store.js";

import {
    sealExecution,
    verifyExecutionIntegrity
} from "../../core/storage/integrity-validator.js";


import { test } from "node:test";

import assert from "node:assert/strict";

import {
    mkdtemp,
    writeFile,
    readFile,
    rm
} from "node:fs/promises";

import { tmpdir } from "node:os";

import { join } from "node:path";

import {
    savePlan
} from "../../core/storage/plan-store.js";

import {
    approvePlan
} from "../../core/storage/approval-store.js";

import {
    startExecution,
    loadExecution,
    finishExecution
} from "../../core/storage/execution-store.js";

import {
    saveEvidence,
    verifyEvidence
} from "../../core/storage/evidence-store.js";

import {
    getExecutionDirectory
} from "../../core/storage/execution-paths.js";

import {
    writeJsonAtomic
} from "../../core/storage/json-storage.js";

import {
    hashFile
} from "../../core/utils/hash.js";


// Datos sintéticos para las pruebas de integración.
// No representan evaluaciones reales de accesibilidad.

const environment = {

    baseUrl: "http://localhost:3000",

    browser: "Chromium",

    browserVersion: "VERSION-DE-PRUEBA",

    operatingSystem: "Windows 11"

};

const automaticCase = {

    id: "ACC-001",

    title: "Contraste del texto",

    objective: "Comprobar el contraste mínimo",

    type: "ACCESSIBILITY",

    priority: "HIGH",

    requirementIds: ["REQ-001"],

    criterionIds: ["WCAG22-1.4.3"],

    preconditions: ["Página disponible"],

    testData: {},

    steps: [
        {
            order: 1,
            action: "Medir el contraste",
            expectedResult: "Contraste suficiente"
        }
    ],

    expectedResult:
        "Contraste mínimo de 4.5:1 para texto normal",

    executionMode: "AUTOMATED"

};

const validPlan = {

    id: "PLAN-001",

    name: "Evaluación de contraste",

    description: "Evaluación del formulario",

    objective: "Comprobar la legibilidad del texto",

    productVersion: "1.0.0",

    createdAt: "2026-11-24T04:00:00.000Z",

    scope: {

        baseUrl: environment.baseUrl,

        includedPages: ["/register"]

    },

    requirements: [
        {
            id: "REQ-001",
            title: "Contraste suficiente",
            description: "El texto debe ser legible.",
            source: "STANDARD",
            sourceReference: "WCAG 2.2 - 1.4.3",
            priority: "HIGH"
        }
    ],

    qualityCriteria: [
        {
            id: "WCAG22-1.4.3",
            standard: "WCAG 2.2",
            reference: "1.4.3",
            name: "Contraste mínimo",
            description: "Evaluar el contraste del texto.",
            category: "ACCESSIBILITY",
            conformityLevel: "AA",
            executionModes: [
                "AUTOMATED",
                "MANUAL"
            ],
            sourceUrl:
                "https://www.w3.org/TR/WCAG22/#contrast-minimum"
        }
    ],

    testCases: [

        automaticCase,

        {
            ...automaticCase,
            id: "ACC-002",
            title: "Revisión manual de contraste",
            executionMode: "MANUAL"
        }

    ],

    exitCriteria: {

        minimumExecutionRate: 90,

        minimumPassRate: 95

    }

};


// Crea un directorio temporal independiente.

async function createTestDirectory(t) {

    const directory = await mkdtemp(
        join(tmpdir(), "uxa-execution-")
    );

    t.after(async () => {

        await rm(directory, {
            recursive: true,
            force: true
        });

    });

    return directory;

}


// Guarda un plan y registra una aprobación sintética.

async function prepareApprovedPlan(directory) {

    const saved = await savePlan(
        validPlan,
        directory
    );

    await approvePlan({

        planId: validPlan.id,

        approvedBy: "Evaluador de prueba",

        reviewedHash: saved.planHash

    }, directory);

    return saved;

}


// Prepara una corrida activa.

async function prepareExecution(t) {

    const directory =
        await createTestDirectory(t);

    await prepareApprovedPlan(directory);

    const execution = await startExecution(

        validPlan.id,

        environment,

        directory

    );

    return {
        directory,
        execution
    };

}


// Guarda una evidencia sintética.

async function createEvidence(
    directory,
    execution,
    testCaseId = "ACC-001"
) {

    return saveEvidence({

        executionId: execution.id,

        testCaseId,

        type: "JSON_REPORT",

        source: "TOOL",

        producer: "Herramienta simulada de prueba",

        description: "Evidencia sintética de contraste",

        content: JSON.stringify({

            contrastRatio: 7.14,

            fixture: true

        })

    }, directory);

}


// Construye resultados sintéticos para comprobar el cierre.

function createResults(execution, evidence) {

    const finishedAt = new Date().toISOString();

    return [

        {
            testCaseId: "ACC-001",

            executionMode: "AUTOMATED",

            status: "PASSED",

            attempted: true,

            startedAt: execution.startedAt,

            finishedAt,

            durationMs:
                Date.parse(finishedAt) -
                Date.parse(execution.startedAt),

            observedResult:
                "Resultado sintético de contraste 7.14:1",

            evidenceIds: [evidence.id]

        },

        {
            testCaseId: "ACC-002",

            executionMode: "MANUAL",

            status: "MANUAL_REQUIRED",

            attempted: false,

            reason: "Requiere evaluación humana",

            evidenceIds: []

        }

    ];

}


// IT-001

test("Impide iniciar una corrida sin aprobación", async t => {

    const directory =
        await createTestDirectory(t);

    await savePlan(validPlan, directory);

    await assert.rejects(

        () => startExecution(
            validPlan.id,
            environment,
            directory
        ),

        /no tiene una aprobación registrada/

    );

});


// IT-002

test("Rechaza entornos distintos al alcance aprobado", async t => {

    const directory =
        await createTestDirectory(t);

    await prepareApprovedPlan(directory);

    await assert.rejects(

        () => startExecution(

            validPlan.id,

            {
                ...environment,
                baseUrl: "http://localhost:9999"
            },

            directory

        ),

        /entorno no coincide/

    );

});


// IT-003

test("Inicia una corrida conservando los casos pendientes y las instantáneas", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    assert.equal(
        execution.status,
        "RUNNING"
    );

    assert.equal(
        execution.results.length,
        2
    );

    assert.ok(

        execution.results.every(
            result =>
                result.status === "DESIGNED" &&
                result.attempted === false
        )

    );

    const recovered = await loadExecution(

        execution.id,

        directory

    );

    assert.equal(
        recovered.plan.id,
        validPlan.id
    );

    assert.equal(
        recovered.approval.planHash,
        execution.planHash
    );

});


// IT-004

test("Almacena una evidencia física y verifica su hash real", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    const evidence = await createEvidence(
        directory,
        execution
    );

    const filePath = join(

        getExecutionDirectory(
            execution.id,
            directory
        ),

        evidence.artifactPath

    );

    assert.equal(
        await hashFile(filePath),
        evidence.sha256
    );

    const content = JSON.parse(
        await readFile(filePath, "utf8")
    );

    assert.equal(
        content.contrastRatio,
        7.14
    );

    const verified = await verifyEvidence(

        execution.id,

        evidence,

        directory

    );

    assert.deepEqual(
        verified,
        evidence
    );

});


// IT-005

test("Detecta modificaciones en los archivos de evidencia", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    const evidence = await createEvidence(
        directory,
        execution
    );

    const filePath = join(

        getExecutionDirectory(
            execution.id,
            directory
        ),

        evidence.artifactPath

    );

    await writeFile(
        filePath,
        '{"contrastRatio":99}',
        "utf8"
    );

    await assert.rejects(

        () => verifyEvidence(
            execution.id,
            evidence,
            directory
        ),

        /SHA-256 no coincide/

    );

});


// IT-006

test("Detecta archivos de evidencia eliminados", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    const evidence = await createEvidence(
        directory,
        execution
    );

    await rm(

        join(

            getExecutionDirectory(
                execution.id,
                directory
            ),

            evidence.artifactPath

        )

    );

    await assert.rejects(

        () => verifyEvidence(
            execution.id,
            evidence,
            directory
        ),

        { code: "ENOENT" }

    );

});


// IT-007

test("Finaliza y recupera una corrida con evidencias verificadas", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    const evidence = await createEvidence(
        directory,
        execution
    );

    const results = createResults(
        execution,
        evidence
    );

    const finished = await finishExecution(

        execution.id,

        results,

        directory

    );

    assert.equal(
        finished.status,
        "COMPLETED"
    );

    const recovered = await loadExecution(

        execution.id,

        directory

    );

    assert.equal(
        recovered.execution.results[0].status,
        "PASSED"
    );

    assert.equal(
        recovered.execution.results[1].status,
        "MANUAL_REQUIRED"
    );

    assert.equal(
        recovered.execution.evidences.length,
        1
    );

});


// IT-008

test("Rechaza resultados de casos ajenos al plan", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    const results = structuredClone(
        execution.results
    );

    results[0].testCaseId = "ACC-999";

    await assert.rejects(

        () => finishExecution(
            execution.id,
            results,
            directory
        ),

        /no pertenece al plan/

    );

});


// IT-009

test("Impide omitir casos pendientes del plan", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    await assert.rejects(

        () => finishExecution(

            execution.id,

            [execution.results[0]],

            directory

        ),

        /todos los casos del plan/

    );

});


// IT-010

test("Rechaza evidencias asociadas a otro caso", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    const evidence = await createEvidence(

        directory,

        execution,

        "ACC-002"

    );

    const results = createResults(
        execution,
        evidence
    );

    await assert.rejects(

        () => finishExecution(
            execution.id,
            results,
            directory
        ),

        /otro caso o corrida/

    );

});


// IT-011

test("Impide modificar una corrida finalizada mediante el almacén", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    const evidence = await createEvidence(
        directory,
        execution
    );

    const results = createResults(
        execution,
        evidence
    );

    await finishExecution(
        execution.id,
        results,
        directory
    );

    await assert.rejects(

        () => finishExecution(
            execution.id,
            results,
            directory
        ),

        /ya fue finalizada/

    );

    await assert.rejects(

        () => createEvidence(
            directory,
            execution
        ),

        /no está disponible/

    );

});


// IT-012

test("Conserva el plan histórico aunque cambie el plan actual", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    await finishExecution(

        execution.id,

        execution.results,

        directory

    );

    const modified = structuredClone(validPlan);

    modified.productVersion = "1.0.1";

    await savePlan(
        modified,
        directory
    );

    const recovered = await loadExecution(

        execution.id,

        directory

    );

    assert.equal(
        recovered.plan.productVersion,
        "1.0.0"
    );

    assert.equal(
        recovered.execution.planHash,
        execution.planHash
    );

});


// IT-013

test("Detecta modificaciones de metadatos después del cierre", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    const evidence = await createEvidence(
        directory,
        execution
    );

    await finishExecution(

        execution.id,

        createResults(execution, evidence),

        directory

    );

    const recordPath = join(

        getExecutionDirectory(
            execution.id,
            directory
        ),

        "evidence-records",

        `${evidence.id}.json`

    );

    await writeJsonAtomic(

        recordPath,

        {
            ...evidence,
            producer: "Productor modificado"
        }

    );

    await assert.rejects(

        () => loadExecution(
            execution.id,
            directory
        ),

        /metadatos de la evidencia fueron modificados/

    );

});


// IT-014

test("Detecta modificaciones en la instantánea histórica del plan", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    const recovered = await loadExecution(
        execution.id,
        directory
    );

    const snapshotPath = join(

        getExecutionDirectory(
            execution.id,
            directory
        ),

        "plan.json"

    );

    await writeJsonAtomic(

        snapshotPath,

        {
            ...recovered.plan,
            objective: "Objetivo modificado"
        }

    );

    await assert.rejects(

        () => loadExecution(
            execution.id,
            directory
        ),

        /instantánea del plan perdió su integridad/

    );

});


// Prepara una corrida finalizada con un resultado fallido.
// Todos los datos de evaluación son sintéticos.

async function prepareFailedExecution(
    t,
    { orphan = false } = {}
) {

    const { directory, execution } =
        await prepareExecution(t);

    const evidence = await saveEvidence({

        executionId: execution.id,

        testCaseId: "ACC-001",

        type: "JSON_REPORT",

        source: "TOOL",

        producer: "Herramienta simulada de prueba",

        description: "Contraste insuficiente sintético",

        content: JSON.stringify({

            contrastRatio: 2.85,

            fixture: true

        })

    }, directory);

    if (orphan) {

        await createEvidence(
            directory,
            execution
        );

    }

    const results = createResults(
        execution,
        evidence
    );

    results[0].status = "FAILED";

    results[0].observedResult =
        "Resultado sintético de contraste 2.85:1";

    const finished = await finishExecution(

        execution.id,

        results,

        directory

    );

    return {

        directory,

        execution: finished,

        evidence

    };

}


// Construye un defecto sintético asociado a la corrida.

function createDefect(execution, evidence) {

    return {

        id: "DEF-001",

        executionId: execution.id,

        title: "Contraste insuficiente",

        description:
            "El texto presenta una relación de contraste insuficiente.",

        type: "ACCESSIBILITY",

        severity: "HIGH",

        priority: "HIGH",

        testCaseIds: ["ACC-001"],

        criterionIds: ["WCAG22-1.4.3"],

        pageUrl: "http://localhost:3000/register",

        affectedElement: "#email-label",

        stepsToReproduce: [

            "Abrir el formulario de registro",

            "Identificar la etiqueta del correo",

            "Medir el contraste"

        ],

        expectedResult:
            "Contraste mínimo de 4.5:1 para texto normal.",

        actualResult:
            "Contraste sintético de 2.85:1.",

        impact:
            "Dificultad de lectura para usuarios con baja visión.",

        recommendation:
            "Aumentar el contraste entre el texto y el fondo.",

        evidenceIds: [evidence.id],

        detectedAt: new Date().toISOString()

    };

}


// Prepara una corrida con su defecto registrado.

async function prepareRunWithDefect(t) {

    const run = await prepareFailedExecution(t);

    const defect = createDefect(

        run.execution,

        run.evidence

    );

    await saveDefects(

        run.execution.id,

        [defect],

        run.directory

    );

    return {

        ...run,

        defect

    };

}


// IT-015

test("Guarda y recupera defectos relacionados con resultados fallidos", async t => {

    const { directory, execution, defect } =
        await prepareRunWithDefect(t);

    const recovered = await loadDefects(

        execution.id,

        directory

    );

    assert.equal(
        recovered.length,
        1
    );

    assert.equal(
        recovered[0].id,
        defect.id
    );

    assert.equal(
        recovered[0].status,
        "OPEN"
    );

    assert.deepEqual(

        recovered[0].evidenceIds,

        defect.evidenceIds

    );

});


// IT-016

test("Rechaza defectos asociados exclusivamente a pruebas aprobadas", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    const evidence = await createEvidence(

        directory,

        execution

    );

    const finished = await finishExecution(

        execution.id,

        createResults(execution, evidence),

        directory

    );

    const defect = createDefect(
        finished,
        evidence
    );

    await assert.rejects(

        () => saveDefects(

            finished.id,

            [defect],

            directory

        ),

        /no tiene un resultado FAILED/

    );

});


// IT-017

test("Rechaza defectos con evidencias inexistentes", async t => {

    const { directory, execution, evidence } =
        await prepareFailedExecution(t);

    const defect = createDefect(
        execution,
        evidence
    );

    defect.evidenceIds = [

        "99999999-9999-4999-8999-999999999999"

    ];

    await assert.rejects(

        () => saveDefects(

            execution.id,

            [defect],

            directory

        ),

        /no existe en la corrida/

    );

});


// IT-018

test("Rechaza defectos con criterios no relacionados", async t => {

    const { directory, execution, evidence } =
        await prepareFailedExecution(t);

    const defect = createDefect(
        execution,
        evidence
    );

    defect.criterionIds = ["WCAG22-9.9.9"];

    await assert.rejects(

        () => saveDefects(

            execution.id,

            [defect],

            directory

        ),

        /criterio/i

    );

});


// IT-019

test("Rechaza defectos fuera del alcance aprobado", async t => {

    const { directory, execution, evidence } =
        await prepareFailedExecution(t);

    const defect = createDefect(
        execution,
        evidence
    );

    defect.pageUrl =
        "http://localhost:3000/admin";

    await assert.rejects(

        () => saveDefects(

            execution.id,

            [defect],

            directory

        ),

        /fuera del alcance/

    );

});


// IT-020

test("Rechaza identificadores de defecto duplicados", async t => {

    const { directory, execution, evidence } =
        await prepareFailedExecution(t);

    const defect = createDefect(
        execution,
        evidence
    );

    await assert.rejects(

        () => saveDefects(

            execution.id,

            [
                defect,
                structuredClone(defect)
            ],

            directory

        ),

        /Identificador de defecto duplicado/

    );

});


// IT-021

test("Impide sellar una corrida sin registro de análisis de defectos", async t => {

    const { directory, execution } =
        await prepareFailedExecution(t);

    await assert.rejects(

        () => sealExecution(

            execution.id,

            directory

        ),

        { code: "ENOENT" }

    );

});


// IT-022

test("Genera y verifica el manifiesto de integridad", async t => {

    const { directory, execution } =
        await prepareRunWithDefect(t);

    const sealed = await sealExecution(

        execution.id,

        directory

    );

    const verified =
        await verifyExecutionIntegrity(

            execution.id,

            directory

        );

    assert.equal(
        verified.valid,
        true
    );

    assert.deepEqual(

        verified.manifest,

        sealed.manifest

    );

    assert.equal(

        verified.manifest.files.length,

        6

    );

    assert.deepEqual(

        verified.untriagedFailedCaseIds,

        []

    );

    for (const file of verified.manifest.files) {

        const filePath = join(

            getExecutionDirectory(
                execution.id,
                directory
            ),

            file.path

        );

        assert.equal(

            await hashFile(filePath),

            file.sha256

        );

    }

});


// IT-023

test("Detecta modificaciones en resultados después del sellado", async t => {

    const { directory, execution } =
        await prepareRunWithDefect(t);

    await sealExecution(

        execution.id,

        directory

    );

    const modified = structuredClone(execution);

    modified.results[0].observedResult =
        "Resultado alterado después del sellado";

    const filePath = join(

        getExecutionDirectory(

            execution.id,

            directory

        ),

        "execution.json"

    );

    await writeJsonAtomic(

        filePath,

        modified

    );

    await assert.rejects(

        () => verifyExecutionIntegrity(

            execution.id,

            directory

        ),

        /manifiesto de integridad no coincide/

    );

});


// IT-024

test("Impide modificar defectos o sellar nuevamente una corrida sellada", async t => {

    const { directory, execution } =
        await prepareRunWithDefect(t);

    await sealExecution(

        execution.id,

        directory

    );

    await assert.rejects(

        () => saveDefects(

            execution.id,

            [],

            directory

        ),

        /ya está sellada/

    );

    await assert.rejects(

        () => sealExecution(

            execution.id,

            directory

        ),

        /ya está sellada/

    );

});


// IT-025

test("Detecta la eliminación de evidencias en corridas selladas", async t => {

    const { directory, execution, evidence } =
        await prepareRunWithDefect(t);

    await sealExecution(

        execution.id,

        directory

    );

    const filePath = join(

        getExecutionDirectory(

            execution.id,

            directory

        ),

        evidence.artifactPath

    );

    await rm(filePath);

    await assert.rejects(

        () => verifyExecutionIntegrity(

            execution.id,

            directory

        ),

        { code: "ENOENT" }

    );

});


// IT-026

test("Identifica pruebas fallidas pendientes de clasificación", async t => {

    const { directory, execution } =
        await prepareFailedExecution(t);

    await saveDefects(

        execution.id,

        [],

        directory

    );

    await sealExecution(

        execution.id,

        directory

    );

    const verified =
        await verifyExecutionIntegrity(

            execution.id,

            directory

        );

    assert.equal(
        verified.valid,
        true
    );

    assert.deepEqual(

        verified.untriagedFailedCaseIds,

        ["ACC-001"]

    );

});


// IT-027

test("Impide sellar corridas con evidencias huérfanas", async t => {

    const { directory, execution, evidence } =
        await prepareFailedExecution(

            t,

            { orphan: true }

        );

    const defect = createDefect(

        execution,

        evidence

    );

    await saveDefects(

        execution.id,

        [defect],

        directory

    );

    await assert.rejects(

        () => sealExecution(

            execution.id,

            directory

        ),

        /inventario de evidencias/

    );

});


// IT-028

test("Impide sellar una corrida que todavía está activa", async t => {

    const { directory, execution } =
        await prepareExecution(t);

    await assert.rejects(

        () => sealExecution(

            execution.id,

            directory

        ),

        /No se puede sellar una corrida activa/

    );

});

