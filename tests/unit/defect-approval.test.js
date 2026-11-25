
import { test } from "node:test";
import assert from "node:assert/strict";

import {
    DefectSchema
} from "../../core/schemas/defect.js";

import {
    ApprovalSchema
} from "../../core/schemas/approval.js";

// Datos sintéticos para validar los esquemas.
// No representan defectos ni aprobaciones reales.

const validDefect = {

    id: "DEF-001",

    executionId:
        "11111111-1111-4111-8111-111111111111",

    title: "Contraste insuficiente",

    description:
        "El texto del formulario presenta bajo contraste.",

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
        "Medir la relación de contraste"
    ],

    expectedResult:
        "Contraste mínimo de 4.5:1 para el texto normal.",

    actualResult:
        "El contraste observado fue de 2.85:1.",

    impact:
        "Dificulta la lectura para usuarios con baja visión.",

    recommendation:
        "Modificar los colores para aumentar el contraste.",

    evidenceIds: [
        "22222222-2222-4222-8222-222222222222"
    ],

    detectedAt: "2026-11-24T04:10:03.000Z"

};

const validApproval = {

    id: "44444444-4444-4444-8444-444444444444",

    planId: "PLAN-001",

    planHash: "b".repeat(64),

    approvedBy: "Evaluador de ejemplo",

    approvedAt: "2026-11-24T04:00:00.000Z",

    decision: "APPROVED",

    comments: "Plan revisado para pruebas unitarias."

};


// PRUEBAS DEL MODELO DEFECT

test("Acepta un defecto válido", () => {

    const result = DefectSchema.safeParse(validDefect);

    assert.equal(result.success, true);
    assert.equal(result.data.status, "OPEN");

});

test("Rechaza una severidad desconocida", () => {

    const invalid = {
        ...validDefect,
        severity: "EXTREME"
    };

    assert.equal(
        DefectSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza defectos sin casos de prueba asociados", () => {

    const invalid = {
        ...validDefect,
        testCaseIds: []
    };

    assert.equal(
        DefectSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza defectos sin evidencias", () => {

    const invalid = {
        ...validDefect,
        evidenceIds: []
    };

    assert.equal(
        DefectSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza evidencias duplicadas en un defecto", () => {

    const invalid = {
        ...validDefect,
        evidenceIds: [
            validDefect.evidenceIds[0],
            validDefect.evidenceIds[0]
        ]
    };

    assert.equal(
        DefectSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza casos duplicados en un defecto", () => {

    const invalid = {
        ...validDefect,
        testCaseIds: ["ACC-001", "ACC-001"]
    };

    assert.equal(
        DefectSchema.safeParse(invalid).success,
        false
    );

});

test("Impide registrar un defecto directamente cerrado", () => {

    const invalid = {
        ...validDefect,
        status: "VERIFIED_CLOSED"
    };

    assert.equal(
        DefectSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza páginas que no utilizan HTTP o HTTPS", () => {

    const invalid = {
        ...validDefect,
        pageUrl: "ftp://localhost/register"
    };

    assert.equal(
        DefectSchema.safeParse(invalid).success,
        false
    );

});


// PRUEBAS DEL MODELO APPROVAL

test("Acepta una aprobación con estructura válida", () => {

    assert.equal(
        ApprovalSchema.safeParse(validApproval).success,
        true
    );

});

test("Rechaza aprobaciones con hash inválido", () => {

    const invalid = {
        ...validApproval,
        planHash: "123456"
    };

    assert.equal(
        ApprovalSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza aprobaciones sin responsable", () => {

    const invalid = {
        ...validApproval,
        approvedBy: "   "
    };

    assert.equal(
        ApprovalSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza identificadores de plan incorrectos", () => {

    const invalid = {
        ...validApproval,
        planId: "INVALID-001"
    };

    assert.equal(
        ApprovalSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza decisiones de aprobación desconocidas", () => {

    const invalid = {
        ...validApproval,
        decision: "AUTO_APPROVED"
    };

    assert.equal(
        ApprovalSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza aprobaciones con fechas inválidas", () => {

    const invalid = {
        ...validApproval,
        approvedAt: "fecha-invalida"
    };

    assert.equal(
        ApprovalSchema.safeParse(invalid).success,
        false
    );

});
