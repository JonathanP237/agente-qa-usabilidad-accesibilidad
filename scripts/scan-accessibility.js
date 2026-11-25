
import { chromium } from "playwright";

import { randomUUID } from "node:crypto";

import { mkdir } from "node:fs/promises";

import { join } from "node:path";

import { fileURLToPath } from "node:url";

import { performance } from "node:perf_hooks";

import {

    scanAccessibility

} from "../core/browser/accessibility-scanner.js";

import {

    writeJsonAtomic

} from "../core/storage/json-storage.js";


// Sistemas que serán evaluados.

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


const invocationId = randomUUID();


const outputDirectory = fileURLToPath(

    new URL(

        `../reports/accessibility/${invocationId}/`,

        import.meta.url

    )

);


// Evalúa una versión de la aplicación.

async function evaluateVersion(browser, target) {

    const context = await browser.newContext({

        viewport: {

            width: 1440,

            height: 900

        },

        locale: "es-CO"

    });


    const start = performance.now();

    const browserErrors = [];

    let screenshot = null;


    try {

        const page = await context.newPage();

        page.setDefaultTimeout(5000);


        page.on("pageerror", error => {

            browserErrors.push(error.message);

        });


        const response = await page.goto(

            target.url,

            {

                waitUntil: "load",

                timeout: 15000

            }

        );


        if (!response || response.status() !== 200) {

            throw new Error(

                "La página no respondió con HTTP 200"

            );

        }


        if (page.url() !== target.url) {

            throw new Error(

                "La página redirigió a otro destino"

            );

        }


        // Captura del estado inicial que será evaluado.

        const screenshotName =
            `${target.version}-page.png`;


        await page.screenshot({

            path: join(
                outputDirectory,
                screenshotName
            ),

            fullPage: true

        });


        screenshot = screenshotName;


        // Ejecuta axe-core realmente.

        const scan = await scanAccessibility(page);


        return {

            invocationId,

            target,

            browser: "Chromium",

            browserVersion: browser.version(),

            viewport: {

                width: 1440,

                height: 900

            },

            screenshot,

            browserErrors,

            totalDurationMs: performance.now() - start,

            ...scan

        };


    } catch (error) {

        process.exitCode = 1;


        return {

            invocationId,

            target,

            status: "ERROR",

            error: error.message,

            browserErrors,

            screenshot,

            durationMs: performance.now() - start

        };


    } finally {

        await context.close();

    }

}


// Programa principal.

async function main() {

    await mkdir(outputDirectory, {

        recursive: true

    });


    const headed =
        process.argv.includes("--headed");


    const browser = await chromium.launch({

        headless: !headed

    });


    const results = [];


    try {

        for (const target of targets) {

            console.log(

                `\nEvaluando accesibilidad de UXA Store ${target.version}`

            );


            const result = await evaluateVersion(

                browser,

                target

            );


            results.push(result);


            await writeJsonAtomic(

                join(

                    outputDirectory,

                    `${target.version}-accessibility.json`

                ),

                result

            );


            if (result.status === "ERROR") {

                console.error(result.error);

                continue;

            }


            console.log(

                "Motor:",

                result.engine.name,

                result.engine.version

            );


            console.log("\nRESUMEN DE REGLAS\n");

            console.table(
                result.summary.categories
            );


            console.log("\nIMPACTO DE LOS HALLAZGOS\n");

            console.table(
                result.summary.impactCounts
            );


            console.log("\nINFRACCIONES DETECTADAS\n");


            console.table(

                result.violations.map(violation => ({

                    rule: violation.ruleId,

                    impact: violation.impact,

                    nodes: violation.affectedNodeCount,

                    wcag: violation.wcagCriterionTags.join(", ")

                }))

            );


        }


    } finally {

        await browser.close();

    }


    // Construye una comparación de ambas versiones.

    const summary = results.map(result => ({

        version: result.target.version,

        status: result.status,

        violationRules:

            result.summary?.categories
                .violations.ruleCount ?? null,

        violationNodes:

            result.summary?.categories
                .violations.nodeOccurrences ?? null,

        passRules:

            result.summary?.categories
                .passes.ruleCount ?? null,

        incompleteRules:

            result.summary?.categories
                .incomplete.ruleCount ?? null,

        inapplicableRules:

            result.summary?.categories
                .inapplicable.ruleCount ?? null,

        error: result.error ?? null

    }));


    await writeJsonAtomic(

        join(outputDirectory, "summary.json"),

        {

            invocationId,

            type: "ACCESSIBILITY_SUMMARY",

            generatedAt: new Date().toISOString(),

            summary

        }

    );


    console.log("\nCOMPARACIÓN DE VERSIONES\n");

    console.table(summary);


    console.log("\nArchivos generados en:");

    console.log(outputDirectory);

}


main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
