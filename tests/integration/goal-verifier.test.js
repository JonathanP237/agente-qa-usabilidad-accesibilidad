
import { test, before, after } from "node:test";

import assert from "node:assert/strict";

import { chromium } from "playwright";

import {

    GOAL_ID,

    observeGoalState,

    evaluateGoal

} from "../../core/usability/goal-verifier.js";


let browser;

const TARGET_URL = "http://uxa.test/store/";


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


// Aplicación controlada para probar el verificador.

async function createPage(t) {

    const context = await browser.newContext();

    t.after(() => context.close());


    const page = await context.newPage();


    await page.route("http://uxa.test/**", route =>

        route.fulfill({

            contentType: "text/html; charset=utf-8",

            body: `

                <!DOCTYPE html>

                <html lang="es">

                <head>
                    <meta charset="UTF-8">
                    <title>Laboratorio de verificación</title>
                </head>

                <body>

                    <button id="keyboard">
                        Agregar teclado
                    </button>

                    <button id="headphones">
                        Agregar audífonos
                    </button>

                    <span id="cart-count">0</span>

                    <section id="cart">
                        Carrito vacío
                    </section>

                    <script>

                        const products = [];


                        function addProduct(name) {

                            products.push(name);

                            document
                                .getElementById("cart-count")
                                .textContent = products.length;

                            document
                                .getElementById("cart")
                                .textContent = products.join(", ");

                        }


                        document
                            .getElementById("keyboard")
                            .addEventListener("click", () => {

                                addProduct("Teclado mecánico");

                            });


                        document
                            .getElementById("headphones")
                            .addEventListener("click", () => {

                                addProduct("Audífonos inalámbricos");

                            });

                    </script>

                </body>

                </html>

            `

        })

    );


    await page.goto(TARGET_URL);


    return page;

}


// Recupera el estado final y ejecuta el oráculo.

async function verify(
    page,
    initial,
    completedInteractions = 1,
    goalId = GOAL_ID
) {

    const final = await observeGoalState(

        page,

        TARGET_URL

    );


    return evaluateGoal({

        goalId,

        initial,

        final,

        completedInteractions

    });

}


// PRUEBA 1

test("Verifica el producto y la cantidad esperados", async t => {

    const page = await createPage(t);

    const initial = await observeGoalState(page, TARGET_URL);


    await page.locator("#keyboard").click();


    const result = await verify(page, initial);


    assert.equal(result.status, "VERIFIED");

    assert.equal(result.goalVerified, true);

    assert.equal(result.initial.cartCount, 0);

    assert.equal(result.final.cartCount, 1);

    assert.equal(result.final.expectedProductPresent, true);

});


// PRUEBA 2

test("No aprueba cuando se agrega un producto diferente", async t => {

    const page = await createPage(t);

    const initial = await observeGoalState(page, TARGET_URL);


    await page.locator("#headphones").click();


    const result = await verify(page, initial);


    assert.equal(result.status, "NOT_ACHIEVED");

    assert.equal(result.goalVerified, false);

    assert.equal(result.final.cartCount, 1);

});


// PRUEBA 3

test("No aprueba cuando la cantidad es incorrecta", async t => {

    const page = await createPage(t);

    const initial = await observeGoalState(page, TARGET_URL);


    await page.locator("#keyboard").click();

    await page.locator("#keyboard").click();


    const result = await verify(page, initial, 2);


    assert.equal(result.status, "NOT_ACHIEVED");

    assert.equal(result.goalVerified, false);

    assert.equal(result.final.cartCount, 2);

});


// PRUEBA 4

test("No atribuye al agente un objetivo que ya estaba cumplido", async t => {

    const page = await createPage(t);


    await page.locator("#keyboard").click();


    const initial = await observeGoalState(page, TARGET_URL);

    const result = await verify(page, initial);


    assert.equal(result.status, "INCONCLUSIVE");

    assert.equal(result.goalVerified, null);

});


// PRUEBA 5

test("No aprueba sin interacciones completadas registradas", async t => {

    const page = await createPage(t);

    const initial = await observeGoalState(page, TARGET_URL);


    await page.locator("#keyboard").click();


    // Simula un estado correcto sin registro de acción.

    const result = await verify(page, initial, 0);


    assert.equal(result.status, "INCONCLUSIVE");

    assert.equal(result.goalVerified, null);

});


// PRUEBA 6

test("No inventa resultados cuando falta el contador", async t => {

    const page = await createPage(t);

    const initial = await observeGoalState(page, TARGET_URL);


    await page.locator("#cart-count").evaluate(

        element => element.remove()

    );


    const result = await verify(page, initial);


    assert.equal(result.status, "INCONCLUSIVE");

    assert.equal(result.goalVerified, null);

    assert.equal(result.final.status, "ERROR");

});


// PRUEBA 7

test("Rechaza cantidades que no se pueden interpretar", async t => {

    const page = await createPage(t);

    const initial = await observeGoalState(page, TARGET_URL);


    await page.locator("#cart-count").evaluate(

        element => element.textContent = "desconocido"

    );


    const result = await verify(page, initial);


    assert.equal(result.status, "INCONCLUSIVE");

    assert.equal(result.final.cartCount, null);

});


// PRUEBA 8

test("No verifica resultados de una página diferente", async t => {

    const page = await createPage(t);

    const initial = await observeGoalState(page, TARGET_URL);


    await page.goto("http://uxa.test/other/");


    const result = await verify(page, initial);


    assert.equal(result.status, "INCONCLUSIVE");

    assert.equal(result.final.status, "ERROR");

});


// PRUEBA 9

test("Detecta contradicciones entre contador y contenido", async t => {

    const page = await createPage(t);

    const initial = await observeGoalState(page, TARGET_URL);


    await page.locator("#cart").evaluate(

        element => element.textContent = "Teclado mecánico"

    );


    const result = await verify(page, initial);


    assert.equal(result.status, "INCONCLUSIVE");

    assert.equal(result.goalVerified, null);

});


// PRUEBA 10

test("No genera un veredicto cuando no existe objetivo configurado", async t => {

    const page = await createPage(t);

    const initial = await observeGoalState(page, TARGET_URL);


    const result = await verify(page, initial, 1, null);


    assert.equal(result.status, "NOT_CONFIGURED");

    assert.equal(result.goalVerified, null);

});
