
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
    runErrorRecovery
} from "../core/usability/error-recovery-analyzer.js";

import {
    writeJsonAtomic
} from "../core/storage/json-storage.js";


// VERSIONES DEL SISTEMA BAJO PRUEBA

const targets = [

    {
        version: "1.0.0",
        url: "http://127.0.0.1:3000/v1/"
    },

    {
        version: "1.0.1",
        url: "http://127.0.0.1:3000/v2/"
    }

];


const viewports = [

    {
        id: "desktop",
        width: 1440,
        height: 900
    },

    {
        id: "mobile",
        width: 390,
        height: 844
    }

];


const invocationId = randomUUID();


const outputDirectory = fileURLToPath(

    new URL(
        `../reports/error-recovery/${invocationId}/`,
        import.meta.url
    )

);


// DATOS SINTÉTICOS

const validName = "Usuario de prueba";

const validEmail = "usuario@ejemplo.com";


const rejectionMessages = [

    "Error",

    "Revisa los campos que presentan errores."

];


const successMessages = [

    "OK",

    "Compra simulada completada correctamente."

];


// FUNCIONES DE OBSERVACIÓN

async function readText(page, selector) {

    const value = await page
        .locator(selector)
        .textContent();

    return value?.trim() ?? null;

}


async function readCart(page) {

    return {

        count: await readText(
            page,
            "#cart-count"
        ),

        containsKeyboard: (

            await page.locator("#cart").innerText()

        ).includes("Teclado mecánico")

    };

}


// Recupera las propiedades de un campo y su mensaje.

async function inspectField(page, selector, errorId) {

    const field = page.locator(selector);

    const errorElement = page.locator(`#${errorId}`);

    const exists = await errorElement.count() === 1;

    const visible = exists
        ? await errorElement.isVisible()
        : false;


    const message = exists

        ? await readText(page, `#${errorId}`)

        : null;


    const describedBy = await field.getAttribute(
        "aria-describedby"
    );


    const errorMessage = await field.getAttribute(
        "aria-errormessage"
    );


    const references = [

        ...(describedBy ?? "")
            .split(/\s+/)
            .filter(Boolean),

        ...(errorMessage ?? "")
            .split(/\s+/)
            .filter(Boolean)

    ];


    return {

        selector,

        value: await field.inputValue(),

        ariaInvalid: await field.getAttribute(
            "aria-invalid"
        ),

        ariaDescribedBy: describedBy,

        ariaErrorMessage: errorMessage,

        errorElementExists: exists,

        errorMessageVisible:
            visible && Boolean(message),

        fieldErrorMessage: message,

        errorAssociated:
            exists && references.includes(errorId),

        nativeValidationMessage:
            await field.evaluate(
                element => element.validationMessage ?? null
            )

    };

}


// Construye los escenarios a partir del campo inválido.

function createScenario({
    id,
    description,
    invalidField
}) {

    const invalidName = invalidField === "name";


    const enteredName = invalidName
        ? ""
        : validName;


    const enteredEmail = invalidName
        ? validEmail
        : "correo-invalido";


    const correctionSelector = invalidName
        ? "#customer-name"
        : "#customer-email";


    const correctionValue = invalidName
        ? validName
        : validEmail;


    // Verifica que el rechazo fue mostrado.

    const rejectionCheck = {

        expected: true,

        async observe(page) {

            return rejectionMessages.includes(

                await readText(
                    page,
                    "#order-status"
                )

            );

        }

    };


    return {

        id,

        description,


        // TAREA 1: INTRODUCIR DATOS INVÁLIDOS.

        rejectionTask: {

            id: `${id}-REJECTION`,

            goal: "Verificar el rechazo de datos inválidos",


            precondition: {

                expected: {

                    cartCount: "0",

                    orderStatus: ""

                },


                async observe(page) {

                    return {

                        cartCount: await readText(
                            page,
                            "#cart-count"
                        ),

                        orderStatus: await readText(
                            page,
                            "#order-status"
                        )

                    };

                }

            },


            steps: [

                {

                    description: "Agregar teclado al carrito",

                    action: "click",

                    selector: '[data-add="keyboard"]',


                    check: {

                        expected: {

                            count: "1",

                            containsKeyboard: true

                        },

                        observe: readCart

                    }

                },

                {

                    description: "Introducir nombre",

                    action: "fill",

                    selector: "#customer-name",

                    value: enteredName

                },

                {

                    description: "Introducir correo",

                    action: "fill",

                    selector: "#customer-email",

                    value: enteredEmail

                },

                {

                    description: "Enviar formulario inválido",

                    action: "click",

                    selector: "#submit-order"

                }

            ],


            finalCheck: rejectionCheck

        },


        // OBSERVAR EL ESTADO DE ERROR.

        async inspectRejection(page) {

            const name = await inspectField(

                page,

                "#customer-name",

                "name-error"

            );


            const email = await inspectField(

                page,

                "#customer-email",

                "email-error"

            );


            const cart = await readCart(page);


            return {

                invalidField,

                generalMessage: await readText(
                    page,
                    "#order-status"
                ),

                fields: {

                    name,

                    email

                },

                invalidFieldDetails:
                    invalidName ? name : email,

                validDataPreserved: invalidName

                    ? email.value === validEmail

                    : name.value === validName,

                cartPreserved:

                    cart.count === "1" &&
                    cart.containsKeyboard,

                cart

            };

        },


        // TAREA 2: CORREGIR ÚNICAMENTE EL DATO INVÁLIDO.

        recoveryTask: {

            id: `${id}-RECOVERY`,

            goal: "Completar la compra después del error",


            precondition: {

                expected: {

                    rejected: true,

                    cartCount: "1",

                    containsKeyboard: true

                },


                async observe(page) {

                    const cart = await readCart(page);

                    return {

                        rejected:
                            await rejectionCheck.observe(page),

                        cartCount: cart.count,

                        containsKeyboard:
                            cart.containsKeyboard

                    };

                }

            },


            steps: [

                {

                    description: "Corregir el campo inválido",

                    action: "fill",

                    selector: correctionSelector,

                    value: correctionValue

                },

                {

                    description: "Enviar formulario corregido",

                    action: "click",

                    selector: "#submit-order"

                }

            ],


            finalCheck: {

                expected: {

                    confirmed: true,

                    cartCount: "0",

                    nameCleared: true,

                    emailCleared: true

                },


                async observe(page) {

                    return {

                        confirmed: successMessages.includes(

                            await readText(
                                page,
                                "#order-status"
                            )

                        ),

                        cartCount: await readText(
                            page,
                            "#cart-count"
                        ),

                        nameCleared: (

                            await page
                                .locator("#customer-name")
                                .inputValue()

                        ) === "",

                        emailCleared: (

                            await page
                                .locator("#customer-email")
                                .inputValue()

                        ) === ""

                    };

                }

            }

        }

    };

}


// ESCENARIOS DEL EXPERIMENTO

const scenarios = [

    createScenario({

        id: "REC-001",

        description: "Recuperación de correo inválido",

        invalidField: "email"

    }),

    createScenario({

        id: "REC-002",

        description: "Recuperación de nombre omitido",

        invalidField: "name"

    })

];


// EJECUCIÓN INDEPENDIENTE DE UN ESCENARIO

async function evaluateScenario(
    browser,
    target,
    viewport,
    scenario
) {

    let context;


    const prefix =
        `${target.version}-${viewport.id}-${scenario.id}`;


    const metadata = {

        invocationId,

        version: target.version,

        targetUrl: target.url,

        device: viewport.id,

        scenarioId: scenario.id,

        browser: "Chromium",

        browserVersion: browser.version(),

        viewport: {

            width: viewport.width,

            height: viewport.height

        }

    };


    try {

        context = await browser.newContext({

            viewport: metadata.viewport,

            locale: "es-CO"

        });


        const page = await context.newPage();

        page.setDefaultTimeout(5000);


        const response = await page.goto(
            target.url,
            {
                waitUntil: "load",
                timeout: 15000
            }
        );


        if (
            response?.status() !== 200 ||
            page.url() !== target.url
        ) {

            throw new Error(
                "No se pudo cargar la aplicación esperada"
            );

        }


        const result = await runErrorRecovery(

            page,

            scenario,

            {

                capture: async (page, phase) => {

                    const fileName =
                        `${prefix}-${phase}.png`;


                    await page.screenshot({

                        path: join(
                            outputDirectory,
                            fileName
                        ),

                        fullPage: true

                    });


                    return fileName;

                }

            }

        );


        return {

            ...metadata,

            ...result

        };


    } catch (error) {

        return {

            ...metadata,

            type: "ERROR_RECOVERY_EXECUTION",

            measurementMode: "AUTOMATED",

            status: "ERROR",

            stage: "SETUP",

            rejection: null,

            recovery: null,

            observations: null,

            evidence: [],

            metrics: {

                rejectionVerified: null,

                recoveryVerified: null,

                rejectionActions: null,

                recoveryActions: null,

                recoveryDurationMs: null,

                satisfaction: null

            },

            error: error.message

        };


    } finally {

        if (context) {

            await context.close();

        }

    }

}


// PROGRAMA PRINCIPAL

async function main() {

    await mkdir(outputDirectory, {

        recursive: true

    });


    const headed = process.argv.includes("--headed");


    const browser = await chromium.launch({

        headless: !headed

    });


    const summary = [];


    try {

        for (const target of targets) {

            for (const viewport of viewports) {

                for (const scenario of scenarios) {

                    const result = await evaluateScenario(

                        browser,

                        target,

                        viewport,

                        scenario

                    );


                    const reportName =
                        `${target.version}-${viewport.id}-${scenario.id}.json`;


                    await writeJsonAtomic(

                        join(outputDirectory, reportName),

                        result

                    );


                    const observations =
                        result.observations;


                    summary.push({

                        version: target.version,

                        device: viewport.id,

                        scenario: scenario.id,

                        status: result.status,

                        rejectionVerified:
                            result.metrics.rejectionVerified,

                        recoveryVerified:
                            result.metrics.recoveryVerified,

                        recoveryActions:
                            result.metrics.recoveryActions,

                        recoveryMs:
                            result.metrics.recoveryDurationMs,

                        generalMessage:
                            observations?.generalMessage ?? null,

                        fieldMessage:
                            observations?.invalidFieldDetails
                                ?.fieldErrorMessage ?? null,

                        fieldMessageVisible:
                            observations?.invalidFieldDetails
                                ?.errorMessageVisible ?? null,

                        ariaInvalid:
                            observations?.invalidFieldDetails
                                ?.ariaInvalid ?? null,

                        errorAssociated:
                            observations?.invalidFieldDetails
                                ?.errorAssociated ?? null,

                        validDataPreserved:
                            observations?.validDataPreserved ?? null,

                        cartPreserved:
                            observations?.cartPreserved ?? null,

                        capturedEvidence: result.evidence.filter(

                            item => item.status === "CAPTURED"

                        ).length,

                        evidenceErrors: result.evidence.filter(

                            item => item.status === "ERROR"

                        ).length,

                        observationError:
                            result.observationError ?? null,

                        report: reportName

                    });


                    console.log(

                        target.version,

                        viewport.id,

                        scenario.id,

                        result.status

                    );


                    if (result.status === "ERROR") {

                        console.error(

                            result.error ??

                            result.recovery?.error ??

                            result.rejection?.error

                        );

                        process.exitCode = 1;

                    }

                }

            }

        }


    } finally {

        await browser.close();

    }


    const totals = {

        planned:

            targets.length *
            viewports.length *
            scenarios.length,

        processed: summary.length,

        rejectionVerified: summary.filter(

            item => item.rejectionVerified === true

        ).length,

        recovered: summary.filter(

            item => item.status === "RECOVERED"

        ).length,

        rejectionNotVerified: summary.filter(

            item => item.status === "REJECTION_NOT_VERIFIED"

        ).length,

        recoveryNotVerified: summary.filter(

            item => item.status === "RECOVERY_NOT_VERIFIED"

        ).length,

        blocked: summary.filter(

            item => item.status === "BLOCKED"

        ).length,

        errors: summary.filter(

            item => item.status === "ERROR"

        ).length,

        observationErrors: summary.filter(

            item => item.observationError !== null

        ).length

    };


    await writeJsonAtomic(

        join(outputDirectory, "summary.json"),

        {

            invocationId,

            type: "ERROR_RECOVERY_SUMMARY",

            measurementMode: "AUTOMATED",

            generatedAt: new Date().toISOString(),

            headed,

            totals,

            summary

        }

    );


    console.log("\nRESULTADOS DE RECUPERACIÓN\n");


    console.table(

        summary.map(item => ({

            version: item.version,

            device: item.device,

            scenario: item.scenario,

            status: item.status,

            rejected: item.rejectionVerified,

            recovered: item.recoveryVerified,

            actions: item.recoveryActions,

            ms: item.recoveryMs === null

                ? null

                : Number(item.recoveryMs.toFixed(2))

        }))

    );


    console.log("\nINDICADORES DE CALIDAD\n");


    console.table(

        summary.map(item => ({

            version: item.version,

            device: item.device,

            scenario: item.scenario,

            fieldMessage: item.fieldMessageVisible,

            ariaInvalid: item.ariaInvalid,

            associated: item.errorAssociated,

            dataPreserved: item.validDataPreserved,

            cartPreserved: item.cartPreserved,

            captures: item.capturedEvidence,

            evidenceErrors: item.evidenceErrors

        }))

    );


    console.log("\nRESUMEN GENERAL\n");

    console.table(totals);


    console.log("\nArchivos generados en:");

    console.log(outputDirectory);

}


main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
