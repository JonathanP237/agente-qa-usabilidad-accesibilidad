
import {
    test,
    before,
    after
} from "node:test";

import assert from "node:assert/strict";

import { chromium } from "playwright";

import {
    runUsabilityTask
} from "../../core/usability/task-runner.js";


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


// Crea un documento de prueba independiente.

async function createPage(t) {

    const context = await browser.newContext();


    t.after(async () => {

        await context.close();

    });


    const page = await context.newPage();

    page.setDefaultTimeout(2000);


    await page.setContent(`

        <!DOCTYPE html>

        <html lang="es">

        <head>

            <title>Prueba de tareas</title>

        </head>

        <body>

            <label for="name">Nombre</label>

            <input id="name">

            <button id="add"
                onclick="
                    document.getElementById('count')
                        .textContent = '1'
                ">

                Agregar producto

            </button>

            <span id="count">0</span>

        </body>

        </html>

    `);


    return page;

}


// Crea una definición reutilizable de tarea.

function createTask(overrides = {}) {

    return {

        id: "USA-FIXTURE",

        goal: "Agregar un producto",


        precondition: {

            expected: "0",

            observe: page => page
                .locator("#count")
                .textContent()

        },


        steps: [

            {

                description: "Agregar producto",

                action: "click",

                selector: "#add"

            }

        ],


        finalCheck: {

            expected: "1",

            observe: page => page
                .locator("#count")
                .textContent()

        },


        ...overrides

    };

}


// IT-059

test("Ejecuta una tarea y verifica su objetivo final", async t => {

    const page = await createPage(t);


    const task = createTask({

        steps: [

            {

                description: "Introducir nombre",

                action: "fill",

                selector: "#name",

                value: "Usuario de prueba"

            },

            {

                description: "Agregar producto",

                action: "click",

                selector: "#add"

            }

        ],


        finalCheck: {

            expected: {

                name: "Usuario de prueba",

                count: "1"

            },


            async observe(page) {

                return {

                    name: await page
                        .locator("#name")
                        .inputValue(),

                    count: await page
                        .locator("#count")
                        .textContent()

                };

            }

        }

    });


    const result = await runUsabilityTask(
        page,
        task
    );


    assert.equal(result.status, "PASSED");

    assert.equal(result.metrics.plannedActions, 2);

    assert.equal(result.metrics.attemptedActions, 2);

    assert.equal(result.metrics.completedActions, 2);

    assert.equal(result.metrics.goalAchieved, true);

    assert.equal(result.metrics.satisfaction, null);

    assert.ok(Number.isFinite(result.durationMs));

    assert.ok(result.durationMs >= 0);

});


// IT-060

test("No aprueba una tarea cuando el objetivo final no se alcanza", async t => {

    const page = await createPage(t);


    const task = createTask({

        finalCheck: {

            expected: "2",

            observe: page => page
                .locator("#count")
                .textContent()

        }

    });


    const result = await runUsabilityTask(
        page,
        task
    );


    assert.equal(result.status, "FAILED");

    assert.equal(result.metrics.completedActions, 1);

    assert.equal(result.metrics.goalAchieved, false);

    assert.equal(result.finalCheck.actual, "1");

    assert.equal(result.finalCheck.expected, "2");

});


// IT-061

test("Bloquea la tarea cuando no se cumplen las precondiciones", async t => {

    const page = await createPage(t);


    const task = createTask({

        precondition: {

            expected: "9",

            observe: page => page
                .locator("#count")
                .textContent()

        }

    });


    const result = await runUsabilityTask(
        page,
        task
    );


    assert.equal(result.status, "BLOCKED");

    assert.equal(result.metrics.attemptedActions, 0);

    assert.equal(result.metrics.completedActions, 0);

    assert.equal(result.metrics.goalAchieved, null);

    assert.equal(result.durationMs, null);

    assert.equal(result.finalCheck, null);


    assert.equal(

        await page.locator("#count").textContent(),

        "0"

    );

});


// IT-062

test("Diferencia una interacción intentada de una completada", async t => {

    const page = await createPage(t);

    page.setDefaultTimeout(250);


    const task = createTask({

        steps: [

            {

                description: "Presionar botón inexistente",

                action: "click",

                selector: "#missing"

            }

        ]

    });


    const result = await runUsabilityTask(
        page,
        task
    );


    assert.equal(result.status, "ERROR");

    assert.equal(result.stage, "ACTION");

    assert.equal(result.metrics.attemptedActions, 1);

    assert.equal(result.metrics.completedActions, 0);

    assert.equal(result.metrics.goalAchieved, null);

    assert.equal(result.steps[0].actionCompleted, false);

    assert.equal(result.finalCheck, null);

    assert.ok(result.error);

});


// IT-063

test("Interrumpe la tarea cuando falla una comprobación intermedia", async t => {

    const page = await createPage(t);


    const task = createTask({

        steps: [

            {

                description: "Agregar producto",

                action: "click",

                selector: "#add",


                check: {

                    expected: "2",

                    observe: page => page
                        .locator("#count")
                        .textContent()

                }

            },

            {

                description: "Introducir nombre",

                action: "fill",

                selector: "#name",

                value: "Usuario de prueba"

            }

        ]

    });


    const result = await runUsabilityTask(
        page,
        task
    );


    assert.equal(result.status, "FAILED");

    assert.equal(result.stage, "STEP_CHECK");

    assert.equal(result.metrics.plannedActions, 2);

    assert.equal(result.metrics.attemptedActions, 1);

    assert.equal(result.metrics.completedActions, 1);

    assert.equal(result.metrics.goalAchieved, null);

    assert.equal(result.finalCheck, null);

    assert.equal(result.steps.length, 1);


    // El segundo paso nunca se realizó.

    assert.equal(

        await page.locator("#name").inputValue(),

        ""

    );

});


// IT-064

test("Rechaza operaciones no soportadas antes de ejecutar la tarea", async t => {

    const page = await createPage(t);


    const task = createTask({

        steps: [

            {

                description: "Operación no permitida",

                action: "unknown",

                selector: "#add"

            }

        ]

    });


    await assert.rejects(

        () => runUsabilityTask(page, task),

        /Operación de interacción no soportada/

    );


    assert.equal(

        await page.locator("#count").textContent(),

        "0"

    );

});
