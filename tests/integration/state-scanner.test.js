
import {
    test,
    before,
    after
} from "node:test";

import assert from "node:assert/strict";

import { chromium } from "playwright";

import {
    scanPageState
} from "../../core/browser/state-scanner.js";


let browser;


before(async () => {

    browser = await chromium.launch({

        headless: true

    });

});


after(async () => {

    if (browser) {

        await browser.close();

    }

});


// Crea una página de prueba con contenido dinámico.

async function createPage(t) {

    const context = await browser.newContext({

        viewport: {

            width: 390,

            height: 844

        }

    });


    t.after(async () => {

        await context.close();

    });


    const page = await context.newPage();


    await page.setContent(`

        <!DOCTYPE html>

        <html lang="es">

        <head>

            <title>Prueba de estados dinámicos</title>

        </head>

        <body>

            <main>

                <h1>Formulario dinámico</h1>

                <button id="show"
                        onclick="
                            document.getElementById('panel')
                                .hidden = false
                        ">

                    Mostrar formulario

                </button>


                <div id="panel" hidden>

                    <input id="email" type="email">

                </div>

            </main>

        </body>

        </html>

    `);


    return page;

}


// IT-050

test("Escanea el estado inicial sin evaluar campos ocultos mediante la regla label", async t => {

    const page = await createPage(t);


    const result = await scanPageState(page);


    assert.equal(

        result.status,

        "SCANNED"

    );


    assert.equal(

        result.scanAttempted,

        true

    );


    assert.ok(

        !result.violations.some(

            violation =>
                violation.ruleId === "label"

        )

    );


    assert.deepEqual(

        result.viewport,

        {

            width: 390,

            height: 844

        }

    );

});


// IT-051

test("Detecta problemas de accesibilidad después de mostrar contenido dinámico", async t => {

    const page = await createPage(t);


    const result = await scanPageState(page, {

        prepare: async page => {

            await page.locator("#show").click();

            const visible = await page
                .locator("#email")
                .isVisible();

            assert.equal(visible, true);

            return {

                formVisible: visible

            };

        }

    });


    assert.equal(

        result.status,

        "SCANNED"

    );


    assert.equal(

        result.observedState.formVisible,

        true

    );


    assert.ok(

        result.violations.some(

            violation =>

                violation.ruleId === "label" &&

                violation.affectedNodes.some(

                    node => JSON.stringify(node.target)
                        .includes("#email")

                )

        )

    );

});


// IT-052

test("No ejecuta axe-core cuando falla la preparación del estado", async t => {

    const page = await createPage(t);

    let scannerCalled = false;


    const result = await scanPageState(page, {

        prepare: async () => {

            throw new Error(
                "Precondición no satisfecha"
            );

        },

        scanner: async () => {

            scannerCalled = true;

            throw new Error(
                "Esta función no debería ejecutarse"
            );

        }

    });


    assert.equal(result.status, "ERROR");

    assert.equal(

        result.failedStage,

        "PREPARATION"

    );

    assert.equal(

        result.scanAttempted,

        false

    );

    assert.equal(scannerCalled, false);

    assert.equal(

        result.summary,

        undefined

    );

});


// IT-053

test("Registra un error técnico del escáner sin inventar resultados", async t => {

    const page = await createPage(t);


    const result = await scanPageState(page, {

        prepare: async () => ({

            formVisible: false

        }),

        scanner: async () => {

            throw new Error(
                "Error controlado del motor"
            );

        }

    });


    assert.equal(result.status, "ERROR");

    assert.equal(

        result.failedStage,

        "ACCESSIBILITY_SCAN"

    );

    assert.equal(result.scanAttempted, true);

    assert.equal(

        result.summary,

        undefined

    );

    assert.equal(

        result.observedState.formVisible,

        false

    );

});
