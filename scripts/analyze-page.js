
import { chromium } from "playwright";

import { randomUUID } from "node:crypto";

import { join } from "node:path";

import { fileURLToPath } from "node:url";

import { performance } from "node:perf_hooks";

import {
    analyzePage
} from "../core/browser/page-analyzer.js";

import {
    writeJsonAtomic
} from "../core/storage/json-storage.js";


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
        `../reports/page-analysis/${invocationId}/`,
        import.meta.url
    )

);


async function main() {

    const browser = await chromium.launch({

        headless: !process.argv.includes("--headed")

    });

    const browserVersion = browser.version();

    const results = [];

    try {

        for (const target of targets) {

            console.log(
                `\nAnalizando UXA Store ${target.version}`
            );

            const context = await browser.newContext({

                viewport: {
                    width: 1440,
                    height: 900
                },

                locale: "es-CO"

            });

            const start = performance.now();

            const browserErrors = [];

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

                if (
                    !response ||
                    response.status() !== 200
                ) {

                    throw new Error(
                        "La página no respondió con HTTP 200"
                    );

                }

                if (page.url() !== target.url) {

                    throw new Error(
                        "La página redirigió a otro destino"
                    );

                }

                const analysis = await analyzePage(page);

                const result = {

                    invocationId,

                    target,

                    tool: "Playwright",

                    browser: "Chromium",

                    browserVersion,

                    durationMs: performance.now() - start,

                    browserErrors,

                    ...analysis

                };

                await writeJsonAtomic(

                    join(
                        outputDirectory,
                        `${target.version}-analysis.json`
                    ),

                    result

                );

                results.push(result);

                console.log("Análisis completado.");

                console.table(result.summary);

            } catch (error) {

                const failure = {

                    target,

                    status: "ERROR",

                    error: error.message,

                    browserErrors,

                    durationMs: performance.now() - start

                };

                results.push(failure);

                await writeJsonAtomic(

                    join(
                        outputDirectory,
                        `${target.version}-error.json`
                    ),

                    failure

                );

                console.error(error.message);

                process.exitCode = 1;

            } finally {

                await context.close();

            }

        }

    } finally {

        await browser.close();

    }


    await writeJsonAtomic(

        join(outputDirectory, "summary.json"),

        {

            invocationId,

            type: "PAGE_ANALYSIS_SUMMARY",

            generatedAt: new Date().toISOString(),

            results: results.map(result => ({

                version: result.target.version,

                url: result.target.url,

                status: result.status,

                summary: result.summary ?? null,

                error: result.error ?? null

            }))

        }

    );


    console.log("\nCOMPARACIÓN DE VERSIONES\n");

    console.table(

        results.map(result => ({

            version: result.target.version,

            status: result.status,

            images: result.summary?.images ?? null,

            missingAlt:
                result.summary?.imagesWithoutAlt ?? null,

            fields: result.summary?.fields ?? null,

            missingHtmlLabels:
                result.summary
                    ?.fieldsWithoutAssociatedHtmlLabel ?? null,

            controlsOutsideTab:
                result.summary
                    ?.controlsOutsideSequentialFocusByTabIndex ?? null

        }))

    );


    console.log("\nArchivos generados en:");

    console.log(outputDirectory);

}


main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
