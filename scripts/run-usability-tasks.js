
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
    runUsabilityTask
} from "../core/usability/task-runner.js";

import {
    writeJsonAtomic
} from "../core/storage/json-storage.js";


// Versiones del sistema bajo prueba.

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


// Tamaños de pantalla.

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
        `../reports/usability-tasks/${invocationId}/`,
        import.meta.url
    )

);


// Funciones auxiliares de observación.

async function readText(page, selector) {

    const text = await page
        .locator(selector)
        .textContent();

    return text?.trim() ?? null;

}


async function visibleProducts(page) {

    return page.locator(".product:visible")
        .evaluateAll(elements =>

            elements.map(element =>
                element.getAttribute("data-id")
            )

        );

}


// Precondición reutilizable para el carrito.

const emptyCart = {

    expected: "0",

    observe: page => readText(
        page,
        "#cart-count"
    )

};


// Verifica que se haya agregado el teclado.

const keyboardInCart = {

    expected: {

        count: "1",

        containsKeyboard: true

    },


    async observe(page) {

        const cartText = await page
            .locator("#cart")
            .innerText();


        return {

            count: await readText(
                page,
                "#cart-count"
            ),

            containsKeyboard:
                cartText.includes("Teclado mecánico")

        };

    }

};


// DEFINICIÓN DE TAREAS

const tasks = [

    // USA-001: buscar un producto.

    {

        id: "USA-001",

        goal: "Encontrar el teclado mecánico",


        precondition: {

            expected: {

                search: "",

                visibleCount: 3

            },


            async observe(page) {

                return {

                    search: await page
                        .locator("#search")
                        .inputValue(),

                    visibleCount: (
                        await visibleProducts(page)
                    ).length

                };

            }

        },


        steps: [

            {

                description: "Buscar Teclado",

                action: "fill",

                selector: "#search",

                value: "Teclado"

            }

        ],


        finalCheck: {

            expected: ["keyboard"],

            observe: visibleProducts

        }

    },


    // USA-002: agregar un producto.

    {

        id: "USA-002",

        goal: "Agregar el teclado al carrito",

        precondition: emptyCart,


        steps: [

            {

                description: "Agregar teclado",

                action: "click",

                selector: '[data-add="keyboard"]'

            }

        ],


        finalCheck: keyboardInCart

    },


    // USA-003: completar una compra simulada.

    {

        id: "USA-003",

        goal: "Completar la compra simulada del teclado",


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

                description: "Agregar teclado",

                action: "click",

                selector: '[data-add="keyboard"]',

                check: keyboardInCart

            },

            {

                description: "Introducir nombre",

                action: "fill",

                selector: "#customer-name",

                value: "Usuario de prueba"

            },

            {

                description: "Introducir correo",

                action: "fill",

                selector: "#customer-email",

                value: "usuario@ejemplo.com"

            },

            {

                description: "Confirmar compra",

                action: "click",

                selector: "#submit-order"

            }

        ],


        finalCheck: {

            expected: {

                cartCount: "0",

                orderConfirmed: true,

                nameCleared: true,

                emailCleared: true

            },


            async observe(page) {

                const message = await readText(
                    page,
                    "#order-status"
                );


                return {

                    cartCount: await readText(
                        page,
                        "#cart-count"
                    ),

                    orderConfirmed: [

                        "OK",

                        "Compra simulada completada correctamente."

                    ].includes(message),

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

];


// Ejecuta una tarea en una sesión independiente.

async function evaluateTask(
    browser,
    target,
    viewport,
    task
) {

    let context;


    const prefix =
        `${target.version}-${viewport.id}-${task.id}`;


    const metadata = {

        invocationId,

        version: target.version,

        targetUrl: target.url,

        device: viewport.id,

        viewport: {

            width: viewport.width,

            height: viewport.height

        },

        browser: "Chromium",

        browserVersion: browser.version()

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
                "No se pudo cargar el sistema esperado"
            );

        }


        // Ejecuta la tarea.

        const result = await runUsabilityTask(
            page,
            task
        );


        // Captura el estado final sin alterar
        // el resultado de la tarea.

        let screenshot = null;

        let evidenceError = null;


        try {

            const fileName = `${prefix}.png`;


            await page.screenshot({

                path: join(
                    outputDirectory,
                    fileName
                ),

                fullPage: true

            });


            screenshot = fileName;


        } catch (error) {

            evidenceError = error.message;

        }


        return {

            ...metadata,

            ...result,

            screenshot,

            evidenceError

        };


    } catch (error) {

        return {

            ...metadata,

            type: "USABILITY_TASK_EXECUTION",

            measurementMode: "AUTOMATED",

            taskId: task.id,

            goal: task.goal,

            status: "ERROR",

            stage: "SETUP",

            durationMs: null,

            metrics: {

                plannedActions: task.steps.length,

                attemptedActions: 0,

                completedActions: 0,

                goalAchieved: null,

                satisfaction: null

            },

            steps: [],

            screenshot: null,

            error: error.message

        };


    } finally {

        if (context) {

            await context.close();

        }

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


    const summary = [];


    try {

        for (const target of targets) {

            for (const viewport of viewports) {

                for (const task of tasks) {

                    console.log(

                        `\n${target.version} | ` +

                        `${viewport.id} | ${task.id}`

                    );


                    const result = await evaluateTask(

                        browser,

                        target,

                        viewport,

                        task

                    );


                    const reportName =

                        `${target.version}-` +

                        `${viewport.id}-${task.id}.json`;


                    await writeJsonAtomic(

                        join(outputDirectory, reportName),

                        result

                    );


                    summary.push({

                        version: target.version,

                        device: viewport.id,

                        task: task.id,

                        status: result.status,

                        stage: result.stage,

                        planned: result.metrics.plannedActions,

                        attempted: result.metrics.attemptedActions,

                        completed: result.metrics.completedActions,

                        goalAchieved: result.metrics.goalAchieved,

                        durationMs: result.durationMs === null

                            ? null

                            : Number(
                                result.durationMs.toFixed(2)
                            ),

                        report: reportName,

                        screenshot: result.screenshot,

                        evidenceError:
                            result.evidenceError ?? null,

                        error: result.error

                    });


                    console.log(

                        "Estado:", result.status,

                        "| Objetivo:", result.metrics.goalAchieved,

                        "| Duración:", result.durationMs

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


    const totals = {

        plannedTasks:

            targets.length *
            viewports.length *
            tasks.length,


        processedTasks: summary.length,


        tasksWithActionsAttempted: summary.filter(

            item => item.attempted > 0

        ).length,


        passed: summary.filter(

            item => item.status === "PASSED"

        ).length,


        failed: summary.filter(

            item => item.status === "FAILED"

        ).length,


        blocked: summary.filter(

            item => item.status === "BLOCKED"

        ).length,


        errors: summary.filter(

            item => item.status === "ERROR"

        ).length

    };


    await writeJsonAtomic(

        join(outputDirectory, "summary.json"),

        {

            invocationId,

            type: "USABILITY_TASK_SUMMARY",

            measurementMode: "AUTOMATED",

            generatedAt: new Date().toISOString(),

            headed,

            totals,

            summary,

            limitations: [

                "No participaron usuarios humanos.",

                "No se evaluó la satisfacción.",

                "Los tiempos corresponden a ejecución automatizada.",

                "El viewport móvil no representa un dispositivo físico."

            ]

        }

    );


    console.log("\nRESULTADOS DE TAREAS\n");


    console.table(

        summary.map(item => ({

            version: item.version,

            device: item.device,

            task: item.task,

            status: item.status,

            planned: item.planned,

            attempted: item.attempted,

            completed: item.completed,

            goal: item.goalAchieved,

            ms: item.durationMs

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
