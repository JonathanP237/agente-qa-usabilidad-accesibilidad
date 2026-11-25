
import { test } from "node:test";
import assert from "node:assert/strict";

import {
    EvidenceSchema
} from "../../core/schemas/evidence.js";

import {
    TestResultSchema
} from "../../core/schemas/test-result.js";

import {
    TestExecutionSchema
} from "../../core/schemas/test-execution.js";

const executionId =
    "11111111-1111-4111-8111-111111111111";

const evidenceId =
    "22222222-2222-4222-8222-222222222222";

// Datos sintéticos para probar los esquemas.
// No representan una ejecución real de accesibilidad.

const validEvidence = {

    id: evidenceId,

    executionId,

    testCaseId: "ACC-001",

    type: "JSON_REPORT",

    source: "TOOL",

    producer: "axe-core",

    description: "Resultado de contraste",

    artifactPath: "evidences/contrast.json",

    sha256: "a".repeat(64),

    capturedAt: "2026-11-24T04:10:01.000Z",

    metadata: {
        contrastRatio: 7.14
    }

};

const validResult = {

    testCaseId: "ACC-001",

    executionMode: "AUTOMATED",

    status: "PASSED",

    attempted: true,

    startedAt: "2026-11-24T04:10:00.000Z",

    finishedAt: "2026-11-24T04:10:02.000Z",

    durationMs: 2000,

    observedResult:
        "El contraste observado fue de 7.14:1",

    evidenceIds: [evidenceId]

};

const validExecution = {

    id: executionId,

    planId: "PLAN-001",

    planHash: "b".repeat(64),

    productVersion: "1.0.0",

    environment: {
        baseUrl: "http://localhost:3000",
        browser: "Chromium",
        browserVersion: "VERSION-DE-EJEMPLO",
        operatingSystem: "Windows 11"
    },

    status: "COMPLETED",

    startedAt: "2026-11-24T04:09:59.000Z",

    finishedAt: "2026-11-24T04:10:03.000Z",

    results: [validResult],

    evidences: [validEvidence]

};

// PRUEBAS DEL MODELO EVIDENCE

test("Acepta una evidencia válida", () => {

    assert.equal(
        EvidenceSchema.safeParse(validEvidence).success,
        true
    );

});

test("Rechaza una huella SHA-256 inválida", () => {

    const invalid = {
        ...validEvidence,
        sha256: "abc123"
    };

    assert.equal(
        EvidenceSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza rutas de evidencia fuera del directorio", () => {

    const invalid = {
        ...validEvidence,
        artifactPath: "evidences/../secret.json"
    };

    assert.equal(
        EvidenceSchema.safeParse(invalid).success,
        false
    );

});

// PRUEBAS DEL MODELO TESTRESULT

test("Acepta un resultado válido", () => {

    assert.equal(
        TestResultSchema.safeParse(validResult).success,
        true
    );

});

test("Rechaza una prueba aprobada sin intento", () => {

    const invalid = {
        ...validResult,
        attempted: false
    };

    assert.equal(
        TestResultSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza un veredicto sin evidencia", () => {

    const invalid = {
        ...validResult,
        evidenceIds: []
    };

    assert.equal(
        TestResultSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza observaciones en pruebas no ejecutadas", () => {

    const invalid = {

        testCaseId: "ACC-001",

        executionMode: "AUTOMATED",

        status: "DESIGNED",

        attempted: false,

        observedResult: "Contraste correcto"

    };

    assert.equal(
        TestResultSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza errores técnicos sin justificación", () => {

    const invalid = {
        ...validResult,
        status: "ERROR"
    };

    assert.equal(
        TestResultSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza resultados con fechas inconsistentes", () => {

    const invalid = {
        ...validResult,
        finishedAt: "2026-11-24T04:09:58.000Z"
    };

    assert.equal(
        TestResultSchema.safeParse(invalid).success,
        false
    );

});

// PRUEBAS DEL MODELO TESTEXECUTION

test("Acepta una corrida de pruebas válida", () => {

    assert.equal(
        TestExecutionSchema.safeParse(validExecution).success,
        true
    );

});

test("Rechaza referencias a evidencias inexistentes", () => {

    const invalid = structuredClone(validExecution);

    invalid.evidences = [];

    assert.equal(
        TestExecutionSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza evidencias de otros casos de prueba", () => {

    const invalid = structuredClone(validExecution);

    invalid.evidences[0].testCaseId = "ACC-002";

    assert.equal(
        TestExecutionSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza resultados duplicados del mismo caso", () => {

    const invalid = structuredClone(validExecution);

    invalid.results.push(
        structuredClone(invalid.results[0])
    );

    assert.equal(
        TestExecutionSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza veredictos manuales sin evidencia humana", () => {

    const invalid = structuredClone(validExecution);

    invalid.results[0].executionMode = "MANUAL";

    assert.equal(
        TestExecutionSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza evidencias pertenecientes a otra corrida", () => {

    const invalid = structuredClone(validExecution);

    invalid.evidences[0].executionId =
        "33333333-3333-4333-8333-333333333333";

    assert.equal(
        TestExecutionSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza corridas completadas sin fecha de cierre", () => {

    const invalid = structuredClone(validExecution);

    delete invalid.finishedAt;

    assert.equal(
        TestExecutionSchema.safeParse(invalid).success,
        false
    );

});
