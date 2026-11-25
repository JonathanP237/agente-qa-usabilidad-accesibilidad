
import {

    test,

    before,

    after

} from "node:test";

import assert from "node:assert/strict";

import { chromium } from "playwright";

import {

    scanAccessibility,

    summarizeAccessibilityResults

} from "../../core/browser/accessibility-scanner.js";


let browser;


// Inicia Chromium antes de ejecutar las pruebas.

before(async () => {

    browser = await chromium.launch({

        headless: true

    });

});


// Libera los recursos al finalizar.

after(async () => {

    if (browser) {

        await browser.close();

    }

});


// Crea un documento HTML controlado.

async function createPage(
    t,
    body,
    { language = "es" } = {}
) {

    const context = await browser.newContext({

        viewport: {

            width: 1440,

            height: 900

        }

    });


    t.after(async () => {

        await context.close();

    });


    const page = await context.newPage();


    await page.setContent(`

        <!DOCTYPE html>

        <html ${language ? `lang="${language}"` : ""}>

        <head>

            <meta charset="UTF-8">

            <title>Laboratorio de accesibilidad</title>

        </head>

        <body>

            <main>

                <h1>Aplicación de prueba</h1>

                ${body}

            </main>

        </body>

        </html>

    `);


    return page;

}


// Imagen de prueba sin dependencias externas.

const imageSource =

    "data:image/svg+xml," +

    encodeURIComponent(`

        <svg xmlns="http://www.w3.org/2000/svg"
             width="80" height="80">

            <rect width="80" height="80"
                  fill="blue"/>

        </svg>

    `);


// IT-043

test("Detecta documentos sin idioma principal declarado", async t => {

    const page = await createPage(

        t,

        "<p>Contenido de prueba</p>",

        { language: null }

    );


    const result = await scanAccessibility(page);


    assert.equal(

        result.status,

        "SCANNED"

    );


    assert.ok(

        result.violations.some(

            violation =>
                violation.ruleId === "html-has-lang"

        )

    );

});


// IT-044

test("Detecta imágenes sin alternativas textuales", async t => {

    const page = await createPage(t, `

        <img id="product-image"
             src="${imageSource}"
             width="80"
             height="80">

    `);


    const result = await scanAccessibility(page);


    const violation = result.violations.find(

        item => item.ruleId === "image-alt"

    );


    assert.ok(violation);


    assert.equal(

        violation.affectedNodeCount,

        1

    );


    assert.ok(

        violation.wcagCriterionTags.includes("wcag111")

    );


    assert.ok(

        violation.affectedNodes.some(

            node => JSON.stringify(node.target)
                .includes("#product-image")

        )

    );

});


// IT-045

test("Detecta campos sin nombres accesibles", async t => {

    const page = await createPage(t, `

        <span>Correo electrónico</span>

        <input id="email" type="email">

    `);


    const result = await scanAccessibility(page);


    const violation = result.violations.find(

        item => item.ruleId === "label"

    );


    assert.ok(violation);


    assert.ok(

        violation.affectedNodes.some(

            node => JSON.stringify(node.target)
                .includes("#email")

        )

    );

});


// IT-046

test("Detecta texto con contraste insuficiente", async t => {

    const page = await createPage(t, `

        <p id="low-contrast"
           style="
               color: #b5b5b5;
               background-color: #ffffff;
               font-size: 16px;
               font-weight: 400;
           ">

            Texto con contraste insuficiente

        </p>

    `);


    const result = await scanAccessibility(page);


    const violation = result.violations.find(

        item => item.ruleId === "color-contrast"

    );


    assert.ok(violation);


    assert.ok(

        violation.wcagCriterionTags.includes("wcag143")

    );


    assert.ok(

        violation.affectedNodes.some(

            node => JSON.stringify(node.target)
                .includes("#low-contrast")

        )

    );

});


// IT-047

test("Reconoce las correcciones de idioma, imágenes y etiquetas", async t => {

    const page = await createPage(t, `

        <img id="product-image"
             src="${imageSource}"
             alt="Cuadrado azul"
             width="80"
             height="80">

        <label for="email">
            Correo electrónico
        </label>

        <input id="email" type="email">

    `);


    const result = await scanAccessibility(page);


    const correctedRules = [

        "html-has-lang",

        "image-alt",

        "label"

    ];


    for (const ruleId of correctedRules) {

        assert.ok(

            !result.violations.some(

                violation =>
                    violation.ruleId === ruleId

            )

        );


        assert.ok(

            result.rawResults.passes.some(

                rule => rule.id === ruleId

            )

        );

    }

});


// IT-048

test("Diferencia categorías, ocurrencias e impactos sin duplicar reglas", () => {

    // Resultados sintéticos para validar las métricas.

    const fixture = {

        violations: [

            {

                id: "image-alt",

                nodes: [

                    { impact: "critical" },

                    { impact: "serious" },

                    { impact: null }

                ]

            }

        ],


        passes: [

            {

                id: "image-alt",

                nodes: [

                    { impact: null }

                ]

            }

        ],


        incomplete: [

            {

                id: "color-contrast",

                nodes: [

                    { impact: "serious" }

                ]

            }

        ],


        inapplicable: [

            {

                id: "video-caption",

                nodes: []

            }

        ]

    };


    const summary =
        summarizeAccessibilityResults(fixture);


    assert.equal(

        summary.distinctReportedRules,

        3

    );


    assert.equal(

        summary.categories.violations.ruleCount,

        1

    );


    assert.equal(

        summary.categories.violations.nodeOccurrences,

        3

    );


    assert.equal(

        summary.categories.passes.ruleCount,

        1

    );


    assert.equal(

        summary.categories.incomplete.ruleCount,

        1

    );


    assert.equal(

        summary.categories.inapplicable.ruleCount,

        1

    );


    assert.deepEqual(

        summary.impactCounts,

        {

            critical: 1,

            serious: 1,

            moderate: 0,

            minor: 0,

            unknown: 1

        }

    );


    assert.equal(summary.requiresReview, true);

    assert.equal(summary.hasViolations, true);

});


// IT-049

test("Rechaza resultados incompletos del motor en lugar de inventar métricas", () => {

    assert.throws(

        () => summarizeAccessibilityResults({

            violations: [],

            passes: [],

            incomplete: []

        }),

        /Categoría de resultados inválida: inapplicable/

    );

});
