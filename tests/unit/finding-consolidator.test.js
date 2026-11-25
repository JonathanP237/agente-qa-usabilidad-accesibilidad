
import { test } from "node:test";

import assert from "node:assert/strict";

import {
    consolidateFindings
} from "../../core/analysis/finding-consolidator.js";


// Construye una regla sintética de axe-core.

function createRule(
    id = "image-alt",
    target = ["#product-image"]
) {

    return {

        id,

        description: "Descripción de prueba",

        tags: ["wcag2a", "wcag111"],

        nodes: [

            {

                target,

                impact: "serious",

                html: '<img id="product-image">',

                failureSummary:
                    "Resultado sintético"

            }

        ]

    };

}


// Construye un escaneo sintético.

function createScan(overrides = {}) {

    return {

        invocationId: "fixture-run",

        version: "1.0.0",

        targetUrl: "http://127.0.0.1:3000/v1/",

        device: "desktop",

        scenarioId: "INITIAL",

        sourceReport: "fixture.json",

        status: "SCANNED",

        engine: {

            version: "4.0.0"

        },

        rawResults: {

            violations: [createRule()],

            incomplete: [],

            passes: [],

            inapplicable: []

        },

        ...overrides

    };

}


// UT — Agrupación entre escenarios y resoluciones.

test("Agrupa ocurrencias coincidentes sin perder las observaciones", () => {

    const result = consolidateFindings([

        createScan(),

        createScan({

            device: "mobile",

            sourceReport: "mobile.json"

        }),

        createScan({

            scenarioId: "CART",

            sourceReport: "cart.json"

        })

    ]);


    assert.equal(result.findings.length, 1);

    const finding = result.findings[0];


    assert.equal(

        finding.occurrenceCount,

        3

    );


    assert.equal(

        finding.observations.length,

        3

    );


    assert.deepEqual(

        finding.devices,

        ["desktop", "mobile"]

    );


    assert.deepEqual(

        finding.scenarios,

        ["INITIAL", "CART"]

    );


    assert.equal(

        result.summary[0].violationNodeOccurrences,

        3

    );


    assert.equal(

        result.summary[0].groupedViolations,

        1

    );

});


// UT — Separación de reglas y elementos.

test("No combina reglas o elementos diferentes", () => {

    const scan = createScan();


    scan.rawResults.violations = [

        createRule("image-alt", ["#image-a"]),

        createRule("image-alt", ["#image-b"]),

        createRule("color-contrast", ["#image-a"])

    ];


    const result = consolidateFindings([scan]);


    assert.equal(result.findings.length, 3);

    assert.equal(result.summary[0].groupedViolations, 3);

});


// UT — Separación entre sistemas y versiones.

test("Mantiene separados los resultados de distintas versiones, URL o motores", () => {

    const result = consolidateFindings([

        createScan(),

        createScan({

            version: "1.0.1",

            targetUrl:
                "http://127.0.0.1:3000/v2/"

        }),

        createScan({

            targetUrl:
                "http://127.0.0.1:3000/other/"

        }),

        createScan({

            device: "mobile",

            engine: {
                version: "4.1.0"
            }

        })

    ]);


    assert.equal(result.findings.length, 4);

    assert.equal(result.summary.length, 2);

    assert.equal(

        new Set(
            result.findings.map(item => item.id)
        ).size,

        4

    );

});


// UT — Separación de infracciones y revisiones.

test("No convierte resultados inconclusos en infracciones", () => {

    const scan = createScan();


    scan.rawResults.incomplete = [

        createRule()

    ];


    const result = consolidateFindings([scan]);


    assert.equal(result.findings.length, 2);

    assert.equal(

        result.summary[0].groupedViolations,

        1

    );

    assert.equal(

        result.summary[0].groupedReviews,

        1

    );

});


// UT — Manejo de errores técnicos.

test("Conserva los errores sin contarlos como escaneos satisfactorios", () => {

    const result = consolidateFindings([

        createScan(),

        createScan({

            scenarioId: "CART",

            status: "ERROR",

            scanAttempted: false,

            failedStage: "PREPARATION",

            error: "Error sintético",

            rawResults: undefined

        })

    ]);


    assert.equal(result.status, "PARTIAL");

    assert.equal(result.errors.length, 1);

    assert.equal(

        result.summary[0].completedScans,

        1

    );

    assert.equal(

        result.summary[0].errorOperations,

        1

    );

    assert.equal(result.findings.length, 1);

});


// UT — Selectores no disponibles.

test("Conserva las ocurrencias sin selector sin inventar grupos", () => {

    const scan = createScan();


    scan.rawResults.violations = [

        createRule("image-alt", [])

    ];


    const result = consolidateFindings([scan]);


    assert.equal(result.findings.length, 0);

    assert.equal(result.unlocatedFindings.length, 1);

    assert.equal(

        result.summary[0].violationNodeOccurrences,

        1

    );

    assert.equal(

        result.summary[0].unlocatedViolationNodes,

        1

    );

});


// UT — Prevención de doble contabilización.

test("Rechaza escaneos duplicados y categorías inválidas", () => {

    assert.throws(

        () => consolidateFindings([

            createScan(),

            createScan()

        ]),

        /Escaneo duplicado/

    );


    const scan = createScan();

    delete scan.rawResults.incomplete;


    assert.throws(

        () => consolidateFindings([scan]),

        /Categoría inválida: incomplete/

    );

});


test("Asocia la evidencia individual únicamente con la observación correspondiente", () => {

    const scan = createScan();


    // Simula una evaluación inconclusa del mismo
    // elemento para verificar que no hereda la
    // evidencia correspondiente a una infracción.

    scan.rawResults.incomplete = [

        createRule()

    ];


    scan.nodeEvidence = {

        records: [

            {

                category: "violations",

                ruleId: "image-alt",

                ruleIndex: 0,

                nodeIndex: 0,

                status: "CAPTURED",

                screenshot:
                    "nodes/fixture-r0-n0.png"

            }

        ]

    };


    const result = consolidateFindings([scan]);


    const violation = result.findings.find(

        item => item.category === "violations"

    );


    const review = result.findings.find(

        item => item.category === "incomplete"

    );


    assert.equal(

        violation.observations[0]
            .nodeEvidence.screenshot,

        "nodes/fixture-r0-n0.png"

    );


    assert.equal(

        review.observations[0].nodeEvidence,

        null

    );

});
