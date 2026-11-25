
import {

    test,

    before,

    after

} from "node:test";


import assert from "node:assert/strict";

import { chromium } from "playwright";


import {

    observeInterface,

    performInteraction,

    releaseObservation

} from "../../core/usability/interaction-observer.js";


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


// Construye una interfaz controlada.

async function createPage(t) {

    const context = await browser.newContext();


    t.after(async () => {

        await context.close();

    });


    const page = await context.newPage();


    await page.setContent(`

        <!DOCTYPE html>

        <html lang="es">

        <head>

            <title>Laboratorio de interacción</title>

        </head>

        <body>

            <label for="search">Buscar producto</label>

            <input id="search" type="search">


            <article>

                <h2>Teclado mecánico</h2>

                <button id="add">

                    Agregar al carrito

                </button>

            </article>


            <button hidden id="hidden">

                Control oculto

            </button>


            <button disabled id="disabled">

                Control deshabilitado

            </button>


            <p id="cart-status">Carrito (0)</p>


            <script>

                document.getElementById("add")
                    .addEventListener("click", () => {

                        document.getElementById("cart-status")
                            .textContent = "Carrito (1)";

                    });

            </script>

        </body>

        </html>

    `);


    return page;

}


// PRUEBA 1

test("Descubre controles visibles y conserva su contexto", async t => {

    const page = await createPage(t);


    const snapshot = await observeInterface(page);


    const controls = snapshot.observation.controls;


    const button = controls.find(

        item => item.text === "Agregar al carrito"

    );


    assert.ok(button);

    assert.ok(button.context.includes("Teclado mecánico"));


    assert.deepEqual(

        button.allowedActions,

        ["click"]

    );


    assert.equal(

        controls.some(

            item => item.text === "Control oculto"

        ),

        false

    );


    const disabled = controls.find(

        item => item.text === "Control deshabilitado"

    );


    assert.equal(disabled.enabled, false);

    assert.deepEqual(disabled.allowedActions, []);


    await releaseObservation(snapshot);

});


// PRUEBA 2

test("Identifica campos por sus etiquetas y ejecuta una entrada de texto real", async t => {

    const page = await createPage(t);


    const snapshot = await observeInterface(page);


    const search = snapshot.observation.controls.find(

        item => item.labels.includes("Buscar producto")

    );


    assert.ok(search);


    const result = await performInteraction(

        snapshot,

        {

            observationId:
                snapshot.observation.observationId,

            controlId: search.controlId,

            action: "fill",

            value: "Teclado"

        }

    );


    assert.equal(result.status, "ACTION_COMPLETED");

    assert.equal(result.attempted, true);


    assert.equal(

        await page.locator("#search").inputValue(),

        "Teclado"

    );


    await releaseObservation(snapshot);

});


// PRUEBA 3

test("Ejecuta un clic real y permite observar el estado resultante", async t => {

    const page = await createPage(t);


    const initial = await observeInterface(page);


    const button = initial.observation.controls.find(

        item => item.text === "Agregar al carrito"

    );


    const result = await performInteraction(

        initial,

        {

            observationId:
                initial.observation.observationId,

            controlId: button.controlId,

            action: "click"

        }

    );


    assert.equal(result.status, "ACTION_COMPLETED");


    await releaseObservation(initial);


    const updated = await observeInterface(page);


    assert.ok(

        updated.observation.visibleText.includes("Carrito (1)")

    );


    assert.notEqual(

        initial.observation.observationId,

        updated.observation.observationId

    );


    await releaseObservation(updated);

});


// PRUEBA 4

test("Rechaza operaciones basadas en observaciones anteriores", async t => {

    const page = await createPage(t);


    const first = await observeInterface(page);

    const second = await observeInterface(page);


    const button = second.observation.controls.find(

        item => item.text === "Agregar al carrito"

    );


    const result = await performInteraction(

        second,

        {

            observationId:
                first.observation.observationId,

            controlId: button.controlId,

            action: "click"

        }

    );


    assert.equal(result.status, "REJECTED");

    assert.equal(result.attempted, false);


    assert.equal(

        await page.locator("#cart-status").textContent(),

        "Carrito (0)"

    );


    await releaseObservation(first);

    await releaseObservation(second);

});


// PRUEBA 5

test("Rechaza controles desconocidos y acciones no autorizadas", async t => {

    const page = await createPage(t);


    const snapshot = await observeInterface(page);


    const unknown = await performInteraction(

        snapshot,

        {

            observationId:
                snapshot.observation.observationId,

            controlId: "C999",

            action: "click"

        }

    );


    assert.equal(unknown.status, "REJECTED");

    assert.equal(unknown.attempted, false);


    const button = snapshot.observation.controls.find(

        item => item.text === "Agregar al carrito"

    );


    const invalid = await performInteraction(

        snapshot,

        {

            observationId:
                snapshot.observation.observationId,

            controlId: button.controlId,

            action: "fill",

            value: "No permitido"

        }

    );


    assert.equal(invalid.status, "REJECTED");

    assert.equal(invalid.attempted, false);


    assert.equal(

        await page.locator("#cart-status").textContent(),

        "Carrito (0)"

    );


    await releaseObservation(snapshot);

});
