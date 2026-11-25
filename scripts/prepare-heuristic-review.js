
import { readFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

import {

    prepareHeuristicReview,

    validateHeuristicReview

} from "../core/usability/heuristic-review.js";

import {
    writeJsonAtomic
} from "../core/storage/json-storage.js";


async function readJson(path) {

    return JSON.parse(
        await readFile(path, "utf8")
    );

}


// Verifica el resumen frente a los informes originales.

async function verifySources(directory, manifest) {

    for (const row of manifest.summary) {

        const execution = await readJson(

            join(directory, row.report)

        );


        if (

            execution.type !== "ERROR_RECOVERY_EXECUTION" ||

            execution.measurementMode !== "AUTOMATED" ||

            execution.invocationId !== manifest.invocationId ||

            execution.version !== row.version ||

            execution.device !== row.device ||

            execution.scenarioId !== row.scenario ||

            execution.status !== row.status

        ) {

            throw new Error(

                `Informe inconsistente: ${row.report}`

            );

        }


        const observations = execution.observations;

        const details =
            observations?.invalidFieldDetails;


        const expected = {

            rejectionVerified:
                execution.metrics.rejectionVerified,

            recoveryVerified:
                execution.metrics.recoveryVerified,

            recoveryActions:
                execution.metrics.recoveryActions,

            generalMessage:
                observations?.generalMessage ?? null,

            fieldMessage:
                details?.fieldErrorMessage ?? null,

            fieldMessageVisible:
                details?.errorMessageVisible ?? null,

            ariaInvalid:
                details?.ariaInvalid ?? null,

            errorAssociated:
                details?.errorAssociated ?? null,

            validDataPreserved:
                observations?.validDataPreserved ?? null,

            cartPreserved:
                observations?.cartPreserved ?? null,

            observationError:
                execution.observationError ?? null

        };


        for (const [field, value] of Object.entries(expected)) {

            if (row[field] !== value) {

                throw new Error(

                    `Observación inconsistente: ${row.report} - ${field}`

                );

            }

        }

    }

}


// MODO 1: PREPARAR LA EVALUACIÓN.

async function prepare(inputDirectory) {

    const directory = resolve(inputDirectory);


    const manifest = await readJson(

        join(directory, "summary.json")

    );


    const packet = prepareHeuristicReview(manifest);


    await verifySources(directory, manifest);


    if (
        manifest.totals?.processed !== packet.evidence.length ||
        !Number.isInteger(manifest.totals?.planned) ||
        manifest.totals.planned < packet.evidence.length
    ) {

        throw new Error(
            "Cobertura de recuperación inconsistente"
        );

    }


    const invocationId = randomUUID();


    const outputDirectory = fileURLToPath(

        new URL(

            `../reports/heuristic-review/${invocationId}/`,

            import.meta.url

        )

    );


    await mkdir(outputDirectory, {
        recursive: true
    });


    const report = {

        ...packet,

        invocationId,

        sourceDirectory: directory,

        generatedAt: new Date().toISOString(),

        sourceCoverage: {

            planned: manifest.totals.planned,

            processed: manifest.totals.processed

        }

    };


    await writeJsonAtomic(

        join(outputDirectory, "review-packet.json"),

        report

    );


    console.log("\nEVIDENCIAS DISPONIBLES\n");


    console.table(

        report.evidence.map(item => ({

            id: item.id,

            status: item.status,

            message: item.observations.generalMessage,

            fieldMessage: item.observations.fieldMessage,

            visible: item.observations.fieldMessageVisible,

            preserved: item.observations.validDataPreserved

        }))

    );


    console.log("\nEVALUACIONES PREPARADAS\n");


    console.table(

        report.evaluations.map(item => ({

            version: item.version,

            heuristic: item.heuristicId,

            evidence: item.evidenceIds.length,

            status: item.status

        }))

    );


    console.log("\nRESUMEN\n");


    console.table({

        evidence: report.evidence.length,

        evaluations: report.evaluations.length,

        withEvidence: report.evaluations.filter(

            item => item.evidenceIds.length > 0

        ).length,

        withoutEvidence: report.evaluations.filter(

            item => item.evidenceIds.length === 0

        ).length

    });


    console.log("\nArchivo preparado:");

    console.log(
        join(outputDirectory, "review-packet.json")
    );

}


// MODO 2: VALIDAR LA RESPUESTA DE KIRO.

async function validate(packetPath, reviewPath) {

    const packet = await readJson(
        resolve(packetPath)
    );


    const review = await readJson(
        resolve(reviewPath)
    );


    const result = validateHeuristicReview(

        packet,

        review

    );


    console.log("\nVALIDACIÓN DE LA EVALUACIÓN\n");


    console.log(

        JSON.stringify(result, null, 2)

    );

}


// PROGRAMA PRINCIPAL.

async function main() {

    const [mode, first, second] =
        process.argv.slice(2);


    if (mode === "prepare" && first) {

        await prepare(first);

        return;

    }


    if (mode === "validate" && first && second) {

        await validate(first, second);

        return;

    }


    throw new Error(

        "Uso: prepare <directorio> o validate <packet.json> <review.json>"

    );

}


main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
