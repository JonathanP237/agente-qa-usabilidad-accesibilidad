
import { test } from "node:test";
import assert from "node:assert/strict";

import {
    TestPlanSchema
} from "../../core/schemas/test-plan.js";

const validPlan = {

    id: "PLAN-001",

    name: "Evaluación de accesibilidad",

    description: "Evaluación del formulario de registro",

    objective: "Verificar la navegación mediante teclado",

    productVersion: "1.0.0",

    createdAt: "2026-11-24T04:00:00.000Z",

    scope: {
        baseUrl: "http://localhost:3000",
        includedPages: ["/register"],
        excludedPages: ["/admin"],
        limitations: []
    },

    requirements: [
        {
            id: "REQ-001",
            title: "Navegación mediante teclado",
            description: "El formulario debe utilizarse sin ratón.",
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
            description: "Operación mediante teclado.",
            category: "ACCESSIBILITY",
            conformityLevel: "A",
            executionModes: ["AUTOMATED", "MANUAL"],
            sourceUrl: "https://www.w3.org/TR/WCAG22/#keyboard"
        }
    ],

    testCases: [
        {
            id: "ACC-001",
            title: "Navegación mediante teclado",
            objective: "Comprobar el acceso al formulario",
            type: "ACCESSIBILITY",
            priority: "HIGH",
            mandatory: true,
            requirementIds: ["REQ-001"],
            criterionIds: ["WCAG22-2.1.1"],
            preconditions: ["Aplicación disponible"],
            testData: {},
            steps: [
                {
                    order: 1,
                    action: "Presionar Tab",
                    expectedResult: "El foco llega al campo esperado"
                }
            ],
            expectedResult: "El formulario permite navegar con teclado",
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

test("Acepta un plan de pruebas válido", () => {

    const result = TestPlanSchema.safeParse(validPlan);

    assert.equal(result.success, true);
    assert.equal(result.data.status, "DRAFT");

});

test("Rechaza referencias a requisitos inexistentes", () => {

    const invalid = structuredClone(validPlan);

    invalid.testCases[0].requirementIds = ["REQ-999"];

    assert.equal(
        TestPlanSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza referencias a criterios inexistentes", () => {

    const invalid = structuredClone(validPlan);

    invalid.testCases[0].criterionIds = ["INVALID-CRITERION"];

    assert.equal(
        TestPlanSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza casos con identificadores duplicados", () => {

    const invalid = structuredClone(validPlan);

    invalid.testCases.push(
        structuredClone(invalid.testCases[0])
    );

    assert.equal(
        TestPlanSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza una modalidad de ejecución incompatible", () => {

    const invalid = structuredClone(validPlan);

    invalid.testCases[0].executionMode = "AI_ASSISTED";

    assert.equal(
        TestPlanSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza pasos con un orden incorrecto", () => {

    const invalid = structuredClone(validPlan);

    invalid.testCases[0].steps[0].order = 3;

    assert.equal(
        TestPlanSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza porcentajes superiores a 100", () => {

    const invalid = structuredClone(validPlan);

    invalid.exitCriteria.minimumPassRate = 110;

    assert.equal(
        TestPlanSchema.safeParse(invalid).success,
        false
    );

});

test("Impide crear un plan directamente aprobado", () => {

    const invalid = structuredClone(validPlan);

    invalid.status = "APPROVED";

    assert.equal(
        TestPlanSchema.safeParse(invalid).success,
        false
    );

});
