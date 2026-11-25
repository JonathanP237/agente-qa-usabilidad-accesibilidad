
import { test } from "node:test";

import assert from "node:assert/strict";

import {
    mkdtemp,
    writeFile,
    rm
} from "node:fs/promises";

import { tmpdir } from "node:os";

import { join } from "node:path";

import {
    savePlan,
    loadPlan,
    getPlanPath
} from "../../core/storage/plan-store.js";

import {
    approvePlan,
    verifyApproval,
    loadApproval,
    getApprovalPath
} from "../../core/storage/approval-store.js";

import {
    writeJsonAtomic
} from "../../core/storage/json-storage.js";


// Plan sintético para las pruebas del almacenamiento.

const validPlan = {

    id: "PLAN-001",

    name: "Evaluación de accesibilidad",

    description: "Evaluación del formulario de registro",

    objective: "Comprobar la navegación mediante teclado",

    productVersion: "1.0.0",

    createdAt: "2026-11-24T04:00:00.000Z",

    scope: {
        baseUrl: "http://localhost:3000",
        includedPages: ["/register"],
        excludedPages: [],
        limitations: []
    },

    requirements: [
        {
            id: "REQ-001",
            title: "Navegación por teclado",
            description: "El formulario debe permitir el uso del teclado.",
            source: "STANDARD",
            sourceReference: "WCAG 2.2 - 2.1.1",
            priority: "HIGH",
            mandatory: true
        }
    ],

    qualityCriteria: [
        {
            id: "WCAG22-2.1.1",
            standard: "WCAG 2.2",
            reference: "2.1.1",
            name: "Teclado",
            description: "Evaluar la operación mediante teclado.",
            category: "ACCESSIBILITY",
            conformityLevel: "A",
            executionModes: ["AUTOMATED", "MANUAL"],
            sourceUrl: "https://www.w3.org/TR/WCAG22/#keyboard"
        }
    ],

    testCases: [
        {
            id: "ACC-001",
            title: "Acceso al campo mediante teclado",
            objective: "Comprobar el acceso al campo de correo.",
            type: "ACCESSIBILITY",
            priority: "HIGH",
            mandatory: true,
            requirementIds: ["REQ-001"],
            criterionIds: ["WCAG22-2.1.1"],
            preconditions: ["Formulario disponible"],
            testData: {},
            steps: [
                {
                    order: 1,
                    action: "Presionar Tab desde la posición inicial",
                    expectedResult: "El foco llega al campo de correo"
                }
            ],
            expectedResult: "El campo de correo recibe el foco mediante teclado.",
            executionMode: "AUTOMATED"
        }
    ],

    exitCriteria: {
        minimumExecutionRate: 90,
        minimumPassRate: 95,
        noOpenCriticalDefects: true,
        mandatoryHighPriorityMustPass: true,
        requireEvidence: true
    }

};


// Crea un entorno independiente para cada prueba.

async function createTestDirectory(t) {

    const directory = await mkdtemp(
        join(tmpdir(), "uxa-plan-store-")
    );

    t.after(async () => {

        await rm(directory, {
            recursive: true,
            force: true
        });

    });

    return directory;

}


// Prepara un plan guardado y su aprobación sintética.

async function prepareApprovedPlan(directory) {

    const saved = await savePlan(
        validPlan,
        directory
    );

    const result = await approvePlan({

        planId: validPlan.id,

        approvedBy: "Evaluador de prueba",

        reviewedHash: saved.planHash

    }, directory);

    return {
        saved,
        approval: result.approval
    };

}


// UT-063

test("Guarda y recupera un plan con el mismo hash", async t => {

    const directory = await createTestDirectory(t);

    const saved = await savePlan(
        validPlan,
        directory
    );

    const loaded = await loadPlan(
        validPlan.id,
        directory
    );

    assert.deepEqual(
        loaded.plan,
        saved.plan
    );

    assert.equal(
        loaded.planHash,
        saved.planHash
    );

});


// UT-064

test("Rechaza el almacenamiento de planes inválidos", async t => {

    const directory = await createTestDirectory(t);

    const invalid = structuredClone(validPlan);

    invalid.testCases = [];

    await assert.rejects(
        () => savePlan(invalid, directory)
    );

    await assert.rejects(
        () => loadPlan(validPlan.id, directory),
        { code: "ENOENT" }
    );

});


// UT-065

test("Rechaza identificadores que intentan salir del directorio", () => {

    assert.throws(

        () => getPlanPath("../../secret"),

        /Identificador de plan inválido/

    );

    assert.throws(

        () => getApprovalPath("../credentials"),

        /Identificador de plan inválido/

    );

});


// UT-066

test("Rechaza un archivo cuyo identificador no coincide", async t => {

    const directory = await createTestDirectory(t);

    const saved = await savePlan(
        validPlan,
        directory
    );

    await writeJsonAtomic(
        saved.filePath,
        {
            ...saved.plan,
            id: "PLAN-999"
        }
    );

    await assert.rejects(

        () => loadPlan(validPlan.id, directory),

        /no coincide/

    );

});


// UT-067

test("Bloquea la verificación de un plan sin aprobación", async t => {

    const directory = await createTestDirectory(t);

    await savePlan(
        validPlan,
        directory
    );

    await assert.rejects(

        () => verifyApproval(validPlan.id, directory),

        /no tiene una aprobación registrada/

    );

});


// UT-068

test("Registra y verifica una aprobación válida", async t => {

    const directory = await createTestDirectory(t);

    const { saved, approval } =
        await prepareApprovedPlan(directory);

    const verified = await verifyApproval(
        validPlan.id,
        directory
    );

    assert.equal(
        verified.approval.id,
        approval.id
    );

    assert.equal(
        verified.planHash,
        saved.planHash
    );

    assert.equal(
        verified.approval.decision,
        "APPROVED"
    );

});


// UT-069

test("Rechaza aprobar un plan modificado después de la revisión", async t => {

    const directory = await createTestDirectory(t);

    const original = await savePlan(
        validPlan,
        directory
    );

    const modified = structuredClone(validPlan);

    modified.exitCriteria.minimumPassRate = 80;

    await savePlan(
        modified,
        directory
    );

    await assert.rejects(

        () => approvePlan({

            planId: validPlan.id,

            approvedBy: "Evaluador de prueba",

            reviewedHash: original.planHash

        }, directory),

        /cambió después de la revisión/

    );

});


// UT-070

test("Invalida la aprobación cuando cambia el plan aprobado", async t => {

    const directory = await createTestDirectory(t);

    await prepareApprovedPlan(directory);

    const modified = structuredClone(validPlan);

    modified.testCases[0].expectedResult =
        "El campo recibe el foco y puede editarse";

    await savePlan(
        modified,
        directory
    );

    await assert.rejects(

        () => verifyApproval(validPlan.id, directory),

        /no corresponde al contenido actual/

    );

});


// UT-071

test("Rechaza registrar una aprobación sin responsable", async t => {

    const directory = await createTestDirectory(t);

    const saved = await savePlan(
        validPlan,
        directory
    );

    await assert.rejects(

        () => approvePlan({

            planId: validPlan.id,

            approvedBy: "   ",

            reviewedHash: saved.planHash

        }, directory)

    );

    await assert.rejects(

        () => loadApproval(validPlan.id, directory),

        { code: "ENOENT" }

    );

});


// UT-072

test("Rechaza una aprobación perteneciente a otro plan", async t => {

    const directory = await createTestDirectory(t);

    const { approval } =
        await prepareApprovedPlan(directory);

    const filePath = getApprovalPath(
        validPlan.id,
        directory
    );

    await writeJsonAtomic(
        filePath,
        {
            ...approval,
            planId: "PLAN-999"
        }
    );

    await assert.rejects(

        () => verifyApproval(validPlan.id, directory),

        /pertenece a otro plan/

    );

});


// UT-073

test("Permite aprobar nuevamente un plan modificado", async t => {

    const directory = await createTestDirectory(t);

    const original =
        await prepareApprovedPlan(directory);

    const modified = structuredClone(validPlan);

    modified.exitCriteria.minimumExecutionRate = 100;

    const saved = await savePlan(
        modified,
        directory
    );

    await approvePlan({

        planId: validPlan.id,

        approvedBy: "Evaluador de prueba",

        reviewedHash: saved.planHash

    }, directory);

    const verified = await verifyApproval(
        validPlan.id,
        directory
    );

    assert.notEqual(
        verified.planHash,
        original.saved.planHash
    );

    assert.equal(
        verified.planHash,
        saved.planHash
    );

});


// UT-074

test("Rechaza una aprobación con contenido JSON corrupto", async t => {

    const directory = await createTestDirectory(t);

    await prepareApprovedPlan(directory);

    const filePath = getApprovalPath(
        validPlan.id,
        directory
    );

    await writeFile(
        filePath,
        '{"planId":',
        "utf8"
    );

    await assert.rejects(

        () => verifyApproval(validPlan.id, directory),

        SyntaxError

    );

});
