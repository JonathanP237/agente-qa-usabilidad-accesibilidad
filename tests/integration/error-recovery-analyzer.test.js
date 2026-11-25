
import {
    test,
    before,
    after
} from "node:test";

import assert from "node:assert/strict";

import { chromium } from "playwright";

import {
    runErrorRecovery
} from "../../core/usability/error-recovery-analyzer.js";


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


// Crea una aplicación controlada.

async function createPage(
    t,
    {
        ignoreRejection = false,
        loseValidData = false
    } = {}
) {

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

            <title>Laboratorio de recuperación</title>

        </head>

        <body>

            <label for="name">Nombre</label>

            <input
                id="name"
                value="Usuario"
            >


            <label for="email">Correo</label>

            <input id="email">


            <button id="submit">

                Enviar

            </button>


            <p id="status"></p>


            <script>

                const name = document
                    .getElementById("name");

                const email = document
                    .getElementById("email");

                const status = document
                    .getElementById("status");


                document.getElementById("submit")
                    .addEventListener("click", () => {

                        const valid =

                            name.value.trim() !== "" &&

                            email.value.includes("@");


                        if (
                            valid ||
                            ${ignoreRejection}
                        ) {

                            status.textContent = "OK";

                        } else {

                            status.textContent = "Error";

                            if (${loseValidData}) {

                                name.value = "";

                            }

                        }

                    });

            </script>

        </body>

        </html>

    `);


    return page;

}


// Construye una definición de escenario.

function createScenario() {

    const readStatus = page => page
        .locator("#status")
        .textContent();


    return {

        id: "REC-FIXTURE",

        description: "Recuperación de correo inválido",


        rejectionTask: {

            id: "REC-FIXTURE-REJECTION",

            goal: "Verificar el rechazo",


            precondition: {

                expected: "",

                observe: readStatus

            },


            steps: [

                {

                    description: "Introducir correo inválido",

                    action: "fill",

                    selector: "#email",

                    value: "incorrecto"

                },

                {

                    description: "Enviar formulario",

                    action: "click",

                    selector: "#submit"

                }

            ],


            finalCheck: {

                expected: "Error",

                observe: readStatus

            }

        },


        async inspectRejection(page) {

            return {

                message: await readStatus(page),

                validDataPreserved: (

                    await page
                        .locator("#name")
                        .inputValue()

                ) === "Usuario"

            };

        },


        recoveryTask: {

            id: "REC-FIXTURE-RECOVERY",

            goal: "Completar la tarea después del rechazo",


            precondition: {

                expected: "Error",

                observe: readStatus

            },


            steps: [

                {

                    description: "Corregir correo",

                    action: "fill",

                    selector: "#email",

                    value: "usuario@ejemplo.com"

                },

                {

                    description: "Reintentar envío",

                    action: "click",

                    selector: "#submit"

                }

            ],


            finalCheck: {

                expected: "OK",

                observe: readStatus

            }

        }

    };

}


// IT-065

test("Verifica el rechazo y la recuperación de un formulario", async t => {

    const page = await createPage(t);


    const result = await runErrorRecovery(

        page,

        createScenario()

    );


    assert.equal(result.status, "RECOVERED");

    assert.equal(result.metrics.rejectionVerified, true);

    assert.equal(result.metrics.recoveryVerified, true);

    assert.equal(result.metrics.rejectionActions, 2);

    assert.equal(result.metrics.recoveryActions, 2);

    assert.equal(result.observations.validDataPreserved, true);

    assert.equal(result.metrics.satisfaction, null);

    assert.ok(
        Number.isFinite(
            result.metrics.recoveryDurationMs
        )
    );

});


// IT-066

test("No ejecuta la recuperación cuando el rechazo no fue verificado", async t => {

    const page = await createPage(t, {

        ignoreRejection: true

    });


    const result = await runErrorRecovery(

        page,

        createScenario()

    );


    assert.equal(

        result.status,

        "REJECTION_NOT_VERIFIED"

    );


    assert.equal(
        result.metrics.rejectionVerified,
        false
    );

    assert.equal(result.recovery, null);

    assert.equal(result.metrics.recoveryVerified, null);

    assert.equal(result.metrics.recoveryActions, null);


    assert.equal(

        await page.locator("#email").inputValue(),

        "incorrecto"

    );

});


// IT-067

test("Detecta pérdida de datos válidos sin corregirlos automáticamente", async t => {

    const page = await createPage(t, {

        loseValidData: true

    });


    const result = await runErrorRecovery(

        page,

        createScenario()

    );


    assert.equal(

        result.status,

        "RECOVERY_NOT_VERIFIED"

    );


    assert.equal(result.metrics.rejectionVerified, true);

    assert.equal(result.metrics.recoveryVerified, false);

    assert.equal(result.observations.validDataPreserved, false);

    assert.equal(result.metrics.recoveryActions, 2);


    assert.equal(

        await page.locator("#name").inputValue(),

        ""

    );

});


// IT-068

test("Conserva el resultado técnico cuando falla la recopilación de observaciones", async t => {

    const page = await createPage(t);

    const scenario = createScenario();


    scenario.inspectRejection = async () => {

        throw new Error(
            "Error controlado de observación"
        );

    };


    const result = await runErrorRecovery(

        page,

        scenario

    );


    assert.equal(result.status, "RECOVERED");

    assert.equal(result.observations, null);

    assert.equal(

        result.observationError,

        "Error controlado de observación"

    );

    assert.equal(result.metrics.recoveryVerified, true);

});


// IT-069

test("Registra errores de captura sin inventar evidencias", async t => {

    const page = await createPage(t);


    const result = await runErrorRecovery(

        page,

        createScenario(),

        {

            capture: async () => {

                throw new Error(
                    "Error controlado de captura"
                );

            }

        }

    );


    assert.equal(result.status, "RECOVERED");

    assert.equal(result.evidence.length, 2);


    assert.ok(

        result.evidence.every(

            item =>

                item.status === "ERROR" &&

                item.screenshot === null

        )

    );


    assert.equal(result.metrics.recoveryVerified, true);

});


// IT-070

test("No intenta una recuperación cuando las precondiciones iniciales no se cumplen", async t => {

    const page = await createPage(t);

    const scenario = createScenario();


    scenario.rejectionTask.precondition.expected =
        "ESTADO_INEXISTENTE";


    const result = await runErrorRecovery(

        page,

        scenario

    );


    assert.equal(result.status, "BLOCKED");

    assert.equal(result.metrics.rejectionVerified, null);

    assert.equal(result.metrics.rejectionActions, 0);

    assert.equal(result.recovery, null);

    assert.equal(result.metrics.recoveryActions, null);


    assert.equal(

        await page.locator("#email").inputValue(),

        ""

    );

});
