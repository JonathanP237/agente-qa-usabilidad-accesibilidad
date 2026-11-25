
import { chromium } from "playwright";

import { randomUUID } from "node:crypto";

import { mkdir } from "node:fs/promises";

import { join } from "node:path";

import { fileURLToPath } from "node:url";

import {
    traceKeyboard,
    probeKeyboardActivation
} from "../core/browser/keyboard-analyzer.js";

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
        `../reports/keyboard-analysis/${invocationId}/`,
        import.meta.url
    )

);


// Ejecuta una operación en una sesión independiente.

async function withFreshPage(browser, target, action) {

    const context = await browser.newContext({

        viewport: {
            width: 1440,
            height: 900
        },

        locale: "es-CO"

    });

    try {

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

        return {

            status: "OBSERVED",

            ...await action(page)

        };

    } catch (error) {

        process.exitCode = 1;

        return {

            status: "ERROR",

            error: error.message

        };

    } finally {

        await context.close();

    }

}


// Realiza las cuatro operaciones sobre una versión.

async function evaluateVersion(browser, target) {

    let focusScreenshot = null;

    const forward = await withFreshPage(
        browser,
        target,
        async page => {

            const trace = await traceKeyboard(page, {

                key: "Tab",

                maxSteps: 40,

                onStep: async step => {

                    // Captura el campo de búsqueda enfocado.

                    if (
                        step.focused?.id === "search" &&
                        focusScreenshot === null
                    ) {

                        const fileName =
                            `${target.version}-search-focus.png`;

                        await page.screenshot({

                            path: join(
                                outputDirectory,
                                fileName
                            )

                        });

                        focusScreenshot = fileName;

                    }

                }

            });

            return {

                ...trace,

                screenshot: focusScreenshot

            };

        }
    );


    const backward = await withFreshPage(
        browser,
        target,
        page => traceKeyboard(page, {

            key: "Shift+Tab",

            maxSteps: 40

        })
    );


    // Prueba de activación mediante Enter o Espacio.

    async function evaluateActivation(key) {

        return withFreshPage(
            browser,
            target,
            async page => {

                const result =
                    await probeKeyboardActivation(page, {

                        targetSelector:
                            '[data-add="keyboard"]',

                        observableSelector:
                            "#cart-count",

                        expectedAfter: "1",

                        activationKey: key,

                        maxSteps: 40

                    });

                const fileName =
                    `${target.version}-${key.toLowerCase()}.png`;

                await page.screenshot({

                    path: join(
                        outputDirectory,
                        fileName
                    ),

                    fullPage: true

                });

                return {

                    ...result,

                    screenshot: fileName

                };

            }
        );

    }


    const enter = await evaluateActivation("Enter");

    const space = await evaluateActivation("Space");


    return {

        target,

        forward,

        backward,

        enter,

        space

    };

}


// Programa principal.

async function main() {

    await mkdir(outputDirectory, {
        recursive: true
    });


    const headed =
        process.argv.includes("--headed");


    const browser = await chromium.launch({

        headless: !headed,

        slowMo: headed ? 250 : 0

    });


    const browserVersion = browser.version();

    const results = [];


    try {

        for (const target of targets) {

            console.log(
                `\nEvaluando teclado en UXA Store ${target.version}`
            );

            const result = await evaluateVersion(
                browser,
                target
            );

            results.push(result);


            await writeJsonAtomic(

                join(
                    outputDirectory,
                    `${target.version}-keyboard.json`
                ),

                result

            );


            console.log("\nRECORRIDO MEDIANTE TAB\n");

            if (result.forward.status === "ERROR") {

                console.error(
                    result.forward.error
                );

            } else {

                console.table(

                    result.forward.steps.map(step => ({

                        step: step.step,

                        key: step.key,

                        tag: step.focused?.tag ?? "-",

                        id: step.focused?.id ?? "-",

                        product:
                            step.focused?.dataAdd ?? "-",

                        tabIndex:
                            step.focused?.tabIndex ?? "-",

                        outline:
                            step.focused?.styles.outlineStyle ?? "-"

                    }))

                );

                console.log(
                    "Fin del recorrido:",
                    result.forward.stopReason
                );

            }

        }

    } finally {

        await browser.close();

    }


    const summary = results.map(result => ({

        version: result.target.version,

        forwardFocused:
            result.forward.uniqueFocusedElements ?? null,

        backwardFocused:
            result.backward.uniqueFocusedElements ?? null,

        enterReachability:
            result.enter.reachability ?? "UNKNOWN",

        enterActivation:
            result.enter.activationStatus ?? "ERROR",

        spaceReachability:
            result.space.reachability ?? "UNKNOWN",

        spaceActivation:
            result.space.activationStatus ?? "ERROR"

    }));


    await writeJsonAtomic(

        join(outputDirectory, "summary.json"),

        {

            invocationId,

            type: "KEYBOARD_ANALYSIS",

            tool: "Playwright",

            browser: "Chromium",

            browserVersion,

            headed,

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
