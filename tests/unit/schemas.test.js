
import { test } from "node:test";
import assert from "node:assert/strict";

import { Priority } from "../../core/schemas/enums.js";
import { RequirementSchema } from "../../core/schemas/requirement.js";
import { QualityCriterionSchema } from "../../core/schemas/quality-criterion.js";
import { TestCaseSchema } from "../../core/schemas/test-case.js";

const requirement = {
    id: "REQ-001",
    title: "Navegación mediante teclado",
    description: "El formulario debe utilizarse sin ratón.",
    source: "STANDARD",
    sourceReference: "WCAG 2.2 - 2.1.1",
    priority: "HIGH",
    mandatory: true
};

const criterion = {
    id: "WCAG22-2.1.1",
    standard: "WCAG 2.2",
    reference: "2.1.1",
    name: "Teclado",
    description: "Evaluar la operación mediante teclado.",
    category: "ACCESSIBILITY",
    conformityLevel: "A",
    executionModes: ["AUTOMATED", "MANUAL"],
    sourceUrl: "https://www.w3.org/TR/WCAG22/#keyboard"
};

const testCase = {
    id: "ACC-001",
    title: "Navegación mediante teclado",
    objective: "Comprobar la navegación del formulario.",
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
            action: "Presionar la tecla Tab",
            expectedResult: "El foco llega al campo esperado"
        }
    ],
    expectedResult: "El formulario permite navegar mediante teclado.",
    executionMode: "AUTOMATED"
};

test("Acepta una prioridad válida", () => {

    assert.equal(
        Priority.safeParse("HIGH").success,
        true
    );

});

test("Rechaza una prioridad desconocida", () => {

    assert.equal(
        Priority.safeParse("URGENT").success,
        false
    );

});

test("Acepta un requisito válido", () => {

    assert.equal(
        RequirementSchema.safeParse(requirement).success,
        true
    );

});

test("Rechaza un requisito sin identificador válido", () => {

    const invalid = {
        ...requirement,
        id: "INVALID"
    };

    assert.equal(
        RequirementSchema.safeParse(invalid).success,
        false
    );

});

test("Acepta un criterio de calidad válido", () => {

    assert.equal(
        QualityCriterionSchema.safeParse(criterion).success,
        true
    );

});

test("Rechaza un nivel WCAG desconocido", () => {

    const invalid = {
        ...criterion,
        conformityLevel: "AAAA"
    };

    assert.equal(
        QualityCriterionSchema.safeParse(invalid).success,
        false
    );

});

test("Acepta un caso de prueba válido", () => {

    const result = TestCaseSchema.safeParse(testCase);

    assert.equal(result.success, true);
    assert.equal(result.data.status, "DESIGNED");

});

test("Rechaza un caso sin trazabilidad a requisitos", () => {

    const invalid = {
        ...testCase,
        requirementIds: []
    };

    assert.equal(
        TestCaseSchema.safeParse(invalid).success,
        false
    );

});

test("Rechaza un caso sin pasos de ejecución", () => {

    const invalid = {
        ...testCase,
        steps: []
    };

    assert.equal(
        TestCaseSchema.safeParse(invalid).success,
        false
    );

});

test("Impide declarar aprobado un caso recién diseñado", () => {

    const invalid = {
        ...testCase,
        status: "PASSED"
    };

    assert.equal(
        TestCaseSchema.safeParse(invalid).success,
        false
    );

});
