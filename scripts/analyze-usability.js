
import { readFile, mkdir } from "node:fs/promises";

import { resolve, join } from "node:path";

import { randomUUID } from "node:crypto";

import { fileURLToPath } from "node:url";

import {
    calculateUsabilityMetrics
} from "../core/usability/usability-metrics.js";

import {
    writeJsonAtomic
} from "../core/storage/json-storage.js";


// Recupera un archivo JSON.

async function readJson(path) {

    return JSON.parse(
        await readFile(path, "utf8")
    );

}


// Recupera los informes individuales.

async function loadExecutions(directory, manifest) {

    if (

        manifest.type !== "USABILITY_TASK_SUMMARY" ||

        manifest.measurementMode !== "AUTOMATED" ||

        typeof manifest.invocationId !== "string" ||

        !Array.isArray(manifest.summary) ||

        !manifest.totals

    ) {

        throw new Error(
            "Resumen de tareas inválido"
        );

    }


    const executions = [];


    for (const row of manifest.summary) {

        const expectedName =

            `${row.version}-${row.device}-${row.task}.json`;


        if (

            row.report !== expectedName ||

            !/^[a-zA-Z0-9._-]+\.json$/.test(row.report)

        ) {

            throw new Error(
                "Nombre de informe inválido"
            );

        }


        const execution = await readJson(

            join(directory, row.report)

        );


        // Comprueba la correspondencia con el resumen.

        if (

            execution.type !== "USABILITY_TASK_EXECUTION" ||

            execution.invocationId !== manifest.invocationId ||

            execution.version !== row.version ||

            execution.device !== row.device ||

            execution.taskId !== row.task ||

            execution.status !== row.status ||

            execution.stage !== row.stage

        ) {

            throw new Error(

                `Informe inconsistente: ${row.report}`

            );

        }


        const metrics = execution.metrics;


        if (

            !metrics ||

            metrics.plannedActions !== row.planned ||

            metrics.attemptedActions !== row.attempted ||

            metrics.completedActions !== row.completed ||

            metrics.goalAchieved !== row.goalAchieved

        ) {

            throw new Error(

                `Métricas inconsistentes: ${row.report}`

            );

        }


        const displayedDuration =

            execution.durationMs === null

                ? null

                : Number(
                    execution.durationMs.toFixed(2)
                );


        if (displayedDuration !== row.durationMs) {

            throw new Error(

                `Duración inconsistente: ${row.report}`

            );

        }


        executions.push({

            ...execution,

            sourceReport: row.report

        });

    }


    return executions;

}


// Valida los totales del informe original.

function validateTotals(manifest, metrics) {

    const coverage = metrics.overall.coverage;

    const effectiveness = metrics.overall.effectiveness;


    const calculated = {

        plannedTasks:
            coverage.plannedTasks,

        processedTasks:
            coverage.processedTasks,

        tasksWithActionsAttempted:
            coverage.tasksWithActionsAttempted,

        passed:
            effectiveness.passed,

        failed:
            effectiveness.failed,

        blocked:
            effectiveness.blocked,

        errors:
            effectiveness.errors

    };


    for (const [key, value] of Object.entries(calculated)) {

        if (manifest.totals[key] !== value) {

            throw new Error(

                `Total inconsistente: ${key}`

            );

        }

    }

}


// Programa principal.

async function main() {

    const inputDirectory = process.argv[2];


    if (!inputDirectory) {

        throw new Error(

            "Debes proporcionar el directorio de tareas"

        );

    }


    const directory = resolve(inputDirectory);


    const manifest = await readJson(

        join(directory, "summary.json")

    );


    const executions = await loadExecutions(

        directory,

        manifest

    );


    const metrics = calculateUsabilityMetrics(

        executions,

        manifest.totals.plannedTasks

    );


    validateTotals(manifest, metrics);


    const invocationId = randomUUID();


    const outputDirectory = fileURLToPath(

        new URL(

            `../reports/usability-metrics/${invocationId}/`,

            import.meta.url

        )

    );


    await mkdir(outputDirectory, {

        recursive: true

    });


    const report = {

        ...metrics,

        invocationId,

        sourceInvocationId: manifest.invocationId,

        sourceDirectory: directory,

        sourceReports: executions.map(
            execution => execution.sourceReport
        ),

        generatedAt: new Date().toISOString(),


        environment: {

            headed: manifest.headed ?? null,

            browsers: [

                ...new Set(
                    executions.map(
                        execution => execution.browser ?? null
                    )
                )

            ],

            browserVersions: [

                ...new Set(
                    executions.map(
                        execution => execution.browserVersion ?? null
                    )
                )

            ]

        }

    };


    await writeJsonAtomic(

        join(outputDirectory, "metrics.json"),

        report

    );


    console.log("\nCOBERTURA DE TAREAS\n");

    console.table(report.overall.coverage);


    console.log("\nEFICACIA AUTOMATIZADA\n");

    console.table(report.overall.effectiveness);


    console.log("\nOPERACIONES DE INTERACCIÓN\n");

    const {
        successfulTaskDurations,
        ...actionMetrics
    } = report.overall.efficiency;


    console.table(actionMetrics);


    console.log("\nDURACIÓN DE TAREAS APROBADAS\n");

    console.table(successfulTaskDurations);


    console.log("\nCOMPARACIÓN POR VERSIÓN\n");


    console.table(

        report.byVersion.map(item => ({

            version: item.version,

            tasks:
                item.metrics.coverage.processedTasks,

            passed:
                item.metrics.effectiveness.passed,

            failed:
                item.metrics.effectiveness.failed,

            blocked:
                item.metrics.effectiveness.blocked,

            errors:
                item.metrics.effectiveness.errors,

            passRate:
                item.metrics.effectiveness.passRateWithVerdict,

            actions:
                item.metrics.efficiency.completedActions

        }))

    );


    console.log("\nCOMPARACIÓN POR TAREA Y RESOLUCIÓN\n");


    console.table(

        report.byCombination.map(item => ({

            version: item.version,

            device: item.device,

            task: item.taskId,

            passed:
                item.metrics.effectiveness.passed,

            failed:
                item.metrics.effectiveness.failed,

            blocked:
                item.metrics.effectiveness.blocked,

            errors:
                item.metrics.effectiveness.errors,

            actions:
                item.metrics.efficiency.completedActions,

            samples:
                item.metrics.efficiency
                    .successfulTaskDurations.sampleSize,

            meanMs:
                item.metrics.efficiency
                    .successfulTaskDurations.meanMs

        }))

    );


    console.log("\nSATISFACCIÓN\n");

    console.table(report.overall.satisfaction);


    console.log("\nInforme generado en:");

    console.log(
        join(outputDirectory, "metrics.json")
    );

}


main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
