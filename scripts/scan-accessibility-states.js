import {
    collectNodeEvidence
} from "../core/browser/node-evidence-collector.js";

import { chromium } from "playwright";

import assert from "node:assert/strict";

import { randomUUID } from "node:crypto";

import { mkdir } from "node:fs/promises";

import { join } from "node:path";

import { fileURLToPath } from "node:url";

import {
    scanPageState
} from "../core/browser/state-scanner.js";

import {
    writeJsonAtomic
} from "../core/storage/json-storage.js";


// VERSIONES DE LA APLICACIÓN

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


// TAMAÑOS DE PANTALLA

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


// IDENTIFICACIÓN DE LA EJECUCIÓN

const invocationId = randomUUID();

const captureNodes = process.argv.includes(
    "--node-evidence"
);

const outputDirectory = fileURLToPath(

    new URL(
        `../reports/accessibility-states/${invocationId}/`,
        import.meta.url
    )

);


// FUNCIONES AUXILIARES

async function readText(page, selector) {

    const value = await page
        .locator(selector)
        .textContent();

    return value?.trim() ?? null;

}


async function verifyEmptyCart(page) {

    assert.equal(

        await readText(page, "#cart-count"),

        "0",

        "El carrito debe estar inicialmente vacío"

    );

}


async function addKeyboard(page) {

    await verifyEmptyCart(page);

    await page
        .locator('[data-add="keyboard"]')
        .click();

    assert.equal(

        await readText(page, "#cart-count"),

        "1",

        "No se pudo preparar el carrito"

    );

}


// ESCENARIOS DE EVALUACIÓN

const scenarios = [

    // ESCENARIO 1: PÁGINA INICIAL

    {

        id: "INITIAL",

        async prepare(page) {

            const visibleProducts = await page
                .locator(".product:visible")
                .count();

            assert.equal(visibleProducts, 3);

            await verifyEmptyCart(page);

            return {

                visibleProducts,

                cartCount: 0

            };

        }

    },


    // ESCENARIO 2: BÚSQUEDA CON RESULTADOS

    {

        id: "SEARCH",

        async prepare(page) {

            await page.locator("#search").fill("Teclado");

            const visibleProducts = await page
                .locator(".product:visible")
                .count();

            assert.equal(visibleProducts, 1);

            const product = await page
                .locator(".product:visible")
                .getAttribute("data-id");

            assert.equal(product, "keyboard");

            return {

                searchTerm: "Teclado",

                visibleProducts,

                product

            };

        }

    },


    // ESCENARIO 3: BÚSQUEDA SIN RESULTADOS

    {

        id: "EMPTY_SEARCH",

        async prepare(page) {

            await page.locator("#search")
                .fill("ProductoInexistente");

            const visibleProducts = await page
                .locator(".product:visible")
                .count();

            assert.equal(visibleProducts, 0);

            const message = await readText(
                page,
                "#search-status"
            );

            assert.equal(
                message,
                "No se encontraron productos"
            );

            return {

                visibleProducts,

                message

            };

        }

    },


    // ESCENARIO 4: CARRITO CON PRODUCTOS

    {

        id: "CART",

        async prepare(page) {

            await addKeyboard(page);

            return {

                cartCount: await readText(
                    page,
                    "#cart-count"
                ),

                cartTotal: await readText(
                    page,
                    "#cart-total"
                ),

                message: await readText(
                    page,
                    "#cart-status"
                )

            };

        }

    },


    // ESCENARIO 5: FORMULARIO INVÁLIDO

    {

        id: "INVALID_FORM",

        async prepare(page) {

            await addKeyboard(page);

            await page.locator("#customer-name")
                .fill("");

            await page.locator("#customer-email")
                .fill("correo-invalido");

            assert.equal(

                await readText(page, "#order-status"),

                ""

            );

            await page.locator("#submit-order").click();


            const message = await readText(
                page,
                "#order-status"
            );


            assert.ok(

                [
                    "Error",
                    "Revisa los campos que presentan errores."
                ].includes(message),

                "No se observó el rechazo esperado"

            );


            assert.equal(

                await readText(page, "#cart-count"),

                "1"

            );


            return {

                message,

                nameError: await readText(
                    page,
                    "#name-error"
                ),

                emailError: await readText(
                    page,
                    "#email-error"
                ),

                nameInvalid: await page
                    .locator("#customer-name")
                    .getAttribute("aria-invalid"),

                emailInvalid: await page
                    .locator("#customer-email")
                    .getAttribute("aria-invalid")

            };

        }

    },


    // ESCENARIO 6: COMPRA EXITOSA

    {

        id: "SUCCESS",

        async prepare(page) {

            await addKeyboard(page);

            await page.locator("#customer-name")
                .fill("Usuario de prueba");

            await page.locator("#customer-email")
                .fill("usuario@ejemplo.com");

            assert.equal(

                await readText(page, "#order-status"),

                ""

            );

            await page.locator("#submit-order").click();


            const cartCount = await readText(
                page,
                "#cart-count"
            );

            const message = await readText(
                page,
                "#order-status"
            );


            assert.equal(cartCount, "0");

            assert.ok(

                [
                    "OK",
                    "Compra simulada completada correctamente."
                ].includes(message),

                "No se observó el resultado de compra esperado"

            );


            assert.equal(

                await page.locator("#customer-name").inputValue(),

                ""

            );

            assert.equal(

                await page.locator("#customer-email").inputValue(),

                ""

            );


            return {

                cartCount,

                message

            };

        }

    }

];


// EJECUTA UN ESCENARIO INDEPENDIENTE

async function evaluateScenario(
    browser,
    target,
    viewport,
    scenario
) {

    let context;

    const filePrefix =
        `${target.version}-${viewport.id}-${scenario.id}`;

    const metadata = {

        invocationId,

        version: target.version,

        targetUrl: target.url,

        device: viewport.id,

        scenarioId: scenario.id,

        browser: "Chromium",

        browserVersion: browser.version()

    };


    try {

        context = await browser.newContext({

            viewport: {

                width: viewport.width,

                height: viewport.height

            },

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


        assert.equal(

            response?.status(),

            200,

            "Respuesta HTTP inesperada"

        );

        assert.equal(

            page.url(),

            target.url,

            "La página redirigió a otro destino"

        );


        const result = await scanPageState(page, {

            prepare: scenario.prepare,

            capture: async page => {

                const fileName = `${filePrefix}.png`;

                await page.screenshot({

                    path: join(
                        outputDirectory,
                        fileName
                    ),

                    fullPage: true

                });

                return fileName;

            }

        });



        let nodeEvidence = null;


        // Solo se intenta capturar nodos cuando
        // el escaneo de accesibilidad se completó.

        if (
            captureNodes &&
            result.status === "SCANNED"
        ) {

            try {

                nodeEvidence = await collectNodeEvidence(

                    page,

                    result,

                    {

                        outputDirectory,

                        filePrefix,

                        maxCaptures: 8

                    }

                );

            } catch (error) {

                nodeEvidence = {

                    type: "NODE_EVIDENCE_COLLECTION",

                    status: "ERROR",

                    summary: null,

                    records: [],

                    error: error.message

                };

                console.error(
                    "Error al recopilar evidencias:",
                    error.message
                );

            }

        }


        return {

            ...metadata,

            ...result,

            nodeEvidence

        };



    } catch (error) {

        return {

            ...metadata,

            status: "ERROR",

            failedStage: "BROWSER_OR_NAVIGATION",

            scanAttempted: false,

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


    const browser = await chromium.launch({

        headless: !process.argv.includes("--headed")

    });


    const summary = [];


    try {

        for (const target of targets) {

            for (const viewport of viewports) {

                for (const scenario of scenarios) {

                    console.log(

                        `\n${target.version} | ` +
                        `${viewport.id} | ${scenario.id}`

                    );


                    const result = await evaluateScenario(

                        browser,

                        target,

                        viewport,

                        scenario

                    );


                    const reportName =
                        `${target.version}-${viewport.id}-` +
                        `${scenario.id}.json`;


                    await writeJsonAtomic(

                        join(outputDirectory, reportName),

                        result

                    );


                    const row = {

                        version: target.version,

                        device: viewport.id,

                        scenario: scenario.id,

                        status: result.status,

                        scanAttempted: result.scanAttempted,

                        violationRules:

                            result.summary?.categories
                                .violations.ruleCount ?? null,

                        violationNodes:

                            result.summary?.categories
                                .violations.nodeOccurrences ?? null,

                        incompleteRules:

                            result.summary?.categories
                                .incomplete.ruleCount ?? null,

                        nodeEvidenceStatus:
                            result.nodeEvidence?.status ?? null,

                        capturedNodes:
                            result.nodeEvidence?.summary?.captured ?? null,

                        skippedNodes:
                            result.nodeEvidence?.summary?.skipped ?? null,

                        evidenceErrors:
                            result.nodeEvidence?.summary?.errors ?? null,

                        report: reportName,

                        error: result.error ?? null

                    };


                    summary.push(row);

                    console.log(

                        "Estado:", row.status,

                        "| Reglas con infracciones:",

                        row.violationRules

                    );


                    if (result.status === "ERROR") {

                        console.error(result.error);

                        process.exitCode = 1;

                    }

                }

            }

        }


    } finally {

        await browser.close();

    }


    const plannedScans =
        targets.length *
        viewports.length *
        scenarios.length;


    const completedScans = summary.filter(

        item => item.status === "SCANNED"

    ).length;


    const errorOperations = summary.filter(

        item => item.status === "ERROR"

    ).length;


    await writeJsonAtomic(

        join(outputDirectory, "summary.json"),

        {

            invocationId,

            generatedAt: new Date().toISOString(),

            plannedScans,

            attemptedScans: summary.filter(
                item => item.scanAttempted
            ).length,

            completedScans,

            errorOperations,

            notProcessedOperations:
                plannedScans - summary.length,

            summary

        }

    );


    console.log("\nRESUMEN DE ESCANEOS\n");

    console.table(

        summary.map(item => ({

            version: item.version,

            device: item.device,

            scenario: item.scenario,

            status: item.status,

            rules: item.violationRules,

            nodes: item.violationNodes,

            review: item.incompleteRules,

            captures: item.capturedNodes,

            skipped: item.skippedNodes,

            evidenceErrors: item.evidenceErrors,

            evidenceStatus: item.nodeEvidenceStatus

        }))

    );


    console.log("\nEscaneos planificados:", plannedScans);

    console.log("Escaneos completados:", completedScans);

    console.log("Operaciones con error:", errorOperations);

    console.log("\nArchivos generados en:");

    console.log(outputDirectory);

}


main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
