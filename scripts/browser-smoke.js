
import { chromium } from "playwright";

import assert from "node:assert/strict";

import { mkdir, writeFile } from "node:fs/promises";

import { join } from "node:path";

import { fileURLToPath } from "node:url";

import { randomUUID } from "node:crypto";

import { performance } from "node:perf_hooks";


const versions = [

    {
        version: "1.0.0",
        url: "http://127.0.0.1:3000/v1/"
    },

    {
        version: "1.0.1",
        url: "http://127.0.0.1:3000/v2/"
    }

];


const invocationId = randomUUID();

const outputDirectory = fileURLToPath(

    new URL(
        `../reports/browser-smoke/${invocationId}/`,
        import.meta.url
    )

);


async function evaluateVersion(browser, target) {

    const context = await browser.newContext({

        viewport: {
            width: 1440,
            height: 900
        },

        locale: "es-CO"

    });

    const checks = [];

    const browserErrors = [];

    const startedAt = new Date().toISOString();

    const start = performance.now();

    let status = "PASSED";

    try {

        const page = await context.newPage();

        page.setDefaultTimeout(5000);

        page.on("pageerror", error => {

            browserErrors.push(error.message);

        });


        // Ejecuta una comprobación y conserva su resultado.

        async function check(id, description, expected, action) {

            const checkStart = performance.now();

            let observed;

            try {

                observed = await action();

            } catch (error) {

                checks.push({

                    id,

                    description,

                    expected,

                    status: "ERROR",

                    error: error.message,

                    durationMs:
                        performance.now() - checkStart

                });

                throw error;

            }

            try {

                assert.deepEqual(observed, expected);

                checks.push({

                    id,

                    description,

                    expected,

                    observed,

                    status: "PASSED",

                    durationMs:
                        performance.now() - checkStart

                });

                console.log(`  PASSED - ${description}`);

            } catch (error) {

                checks.push({

                    id,

                    description,

                    expected,

                    observed,

                    status: "FAILED",

                    durationMs:
                        performance.now() - checkStart

                });

                throw error;

            }

        }


        // SMK-001: Disponibilidad de la página.

        await check(

            "SMK-001",

            "Disponibilidad HTTP",

            200,

            async () => {

                const response = await page.goto(

                    target.url,

                    { waitUntil: "load" }

                );

                if (page.url() !== target.url) {

                    throw new Error(
                        "La página redirigió a otro destino"
                    );

                }

                return response?.status() ?? null;

            }

        );


        // SMK-002: Título de la página.

        await check(

            "SMK-002",

            "Título de la aplicación",

            "UXA Store",

            () => page.title()

        );


        // SMK-003: Productos iniciales.

        await check(

            "SMK-003",

            "Cantidad inicial de productos",

            3,

            () => page.locator(".product:visible").count()

        );


        // Captura del estado inicial.

        await page.screenshot({

            path: join(
                outputDirectory,
                `${target.version}-initial.png`
            ),

            fullPage: true

        });


        // SMK-004: Búsqueda de productos.

        await check(

            "SMK-004",

            "Buscar teclado mecánico",

            1,

            async () => {

                await page.locator("#search")
                    .fill("Teclado");

                return page
                    .locator(".product:visible")
                    .count();

            }

        );


        // SMK-005: Agregar un producto al carrito.

        await check(

            "SMK-005",

            "Agregar teclado al carrito",

            "1",

            async () => {

                await page
                    .locator('[data-add="keyboard"]')
                    .click();

                return page
                    .locator("#cart-count")
                    .textContent();

            }

        );


        // Captura del carrito con el producto agregado.

        await page.screenshot({

            path: join(
                outputDirectory,
                `${target.version}-cart.png`
            ),

            fullPage: true

        });


        // SMK-006: Vaciar carrito.

        await check(

            "SMK-006",

            "Vaciar carrito",

            "0",

            async () => {

                await page
                    .locator("#clear-cart")
                    .click();

                return page
                    .locator("#cart-count")
                    .textContent();

            }

        );

    } catch (error) {

        status = checks.some(

            check => check.status === "FAILED"

        ) ? "FAILED" : "ERROR";

        console.error(
            `  ${status}: ${error.message}`
        );

    } finally {

        await context.close();

    }


    return {

        version: target.version,

        url: target.url,

        status,

        startedAt,

        finishedAt: new Date().toISOString(),

        durationMs: performance.now() - start,

        plannedChecks: 6,

        attemptedChecks: checks.length,

        passedChecks: checks.filter(
            check => check.status === "PASSED"
        ).length,

        failedChecks: checks.filter(
            check => check.status === "FAILED"
        ).length,

        errorChecks: checks.filter(
            check => check.status === "ERROR"
        ).length,

        notAttemptedChecks: 6 - checks.length,

        browserErrors,

        checks

    };

}


async function main() {

    await mkdir(outputDirectory, {
        recursive: true
    });

    const browser = await chromium.launch({

        headless: !process.argv.includes("--headed"),

        slowMo: process.argv.includes("--headed")
            ? 500
            : 0

    });

    const results = [];

    const browserVersion = browser.version();

    try {

        for (const target of versions) {

            console.log(
                `\nEvaluando UXA Store ${target.version}`
            );

            console.log(target.url);

            const result = await evaluateVersion(
                browser,
                target
            );

            results.push(result);

        }

    } finally {

        await browser.close();

    }


    const report = {

        invocationId,

        type: "BROWSER_SMOKE_TEST",

        tool: "Playwright",

        browser: "Chromium",

        browserVersion,

        generatedAt: new Date().toISOString(),

        results

    };


    await writeFile(

        join(outputDirectory, "smoke-report.json"),

        JSON.stringify(report, null, 2),

        "utf8"

    );


    console.log("\nRESUMEN DE RESULTADOS\n");

    console.table(

        results.map(result => ({

            version: result.version,

            status: result.status,

            planned: result.plannedChecks,

            attempted: result.attemptedChecks,

            passed: result.passedChecks,

            failed: result.failedChecks,

            errors: result.errorChecks,

            pending: result.notAttemptedChecks

        }))

    );

    console.log("\nArchivos generados en:");

    console.log(outputDirectory);

    if (results.some(
        result => result.status !== "PASSED"
    )) {

        process.exitCode = 1;

    }

}


main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
