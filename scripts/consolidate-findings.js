
import { readFile } from "node:fs/promises";

import { resolve, join } from "node:path";

import { randomUUID } from "node:crypto";

import { fileURLToPath } from "node:url";

import {
    consolidateFindings
} from "../core/analysis/finding-consolidator.js";

import {
    writeJsonAtomic
} from "../core/storage/json-storage.js";


// Recupera un archivo JSON.

async function readJson(path) {

    const content = await readFile(path, "utf8");

    return JSON.parse(content);

}


// Recupera y valida los informes originales.

async function loadScans(directory, manifest) {

    const scans = [];


    if (!Array.isArray(manifest.summary)) {

        throw new Error(
            "El resumen de escaneos no es válido"
        );

    }


    for (const row of manifest.summary) {

        const expectedName =
            `${row.version}-${row.device}-${row.scenario}.json`;


        // Evita utilizar nombres inesperados.

        if (
            row.report !== expectedName ||
            !/^[a-zA-Z0-9._-]+\.json$/.test(row.report)
        ) {

            throw new Error(
                "Nombre de informe inválido"
            );

        }


        const scan = await readJson(

            join(directory, row.report)

        );


        // Verifica que el informe corresponda
        // con el registro del resumen.

        if (

            scan.invocationId !== manifest.invocationId ||

            scan.version !== row.version ||

            scan.device !== row.device ||

            scan.scenarioId !== row.scenario ||

            scan.status !== row.status

        ) {

            throw new Error(

                `Informe inconsistente: ${row.report}`

            );

        }


        if (scan.status === "SCANNED") {

            const violations =
                scan.rawResults?.violations;

            const incomplete =
                scan.rawResults?.incomplete;


            if (
                !Array.isArray(violations) ||
                !Array.isArray(incomplete)
            ) {

                throw new Error(
                    `Resultados inválidos: ${row.report}`
                );

            }


            const violationNodes = violations.reduce(

                (total, rule) =>
                    total + rule.nodes.length,

                0

            );


            if (

                violations.length !== row.violationRules ||

                violationNodes !== row.violationNodes ||

                incomplete.length !== row.incompleteRules

            ) {

                throw new Error(

                    `Métricas inconsistentes: ${row.report}`

                );

            }

        }


        scans.push({

            ...scan,

            sourceReport: row.report

        });

    }


    return scans;

}


// Programa principal.

async function main() {

    const inputDirectory = process.argv[2];


    if (!inputDirectory) {

        throw new Error(

            "Debes proporcionar el directorio de escaneos"

        );

    }


    const directory = resolve(inputDirectory);


    const manifest = await readJson(

        join(directory, "summary.json")

    );


    const scans = await loadScans(

        directory,

        manifest

    );


    const consolidated = consolidateFindings(scans);


    const completedScans = scans.filter(

        scan => scan.status === "SCANNED"

    ).length;


    const errorOperations = scans.filter(

        scan => scan.status === "ERROR"

    ).length;


    if (

        !Number.isInteger(manifest.plannedScans) ||

        manifest.plannedScans < scans.length ||

        completedScans !== manifest.completedScans ||

        errorOperations !== manifest.errorOperations

    ) {

        throw new Error(

            "La cobertura registrada no coincide con los informes"

        );

    }


    const invocationId = randomUUID();


    const outputDirectory = fileURLToPath(

        new URL(

            `../reports/accessibility-consolidated/${invocationId}/`,

            import.meta.url

        )

    );


    const report = {

        ...consolidated,

        status: completedScans < manifest.plannedScans
            ? "PARTIAL"
            : consolidated.status,

        invocationId,

        sourceInvocationId: manifest.invocationId,

        sourceDirectory: directory,

        generatedAt: new Date().toISOString(),

        coverage: {

            plannedScans: manifest.plannedScans,

            completedScans,

            errorOperations,

            notProcessedOperations:
                manifest.plannedScans - scans.length

        }

    };


    await writeJsonAtomic(

        join(outputDirectory, "findings.json"),

        report

    );


    await writeJsonAtomic(

        join(outputDirectory, "summary.json"),

        {

            invocationId,

            sourceInvocationId: manifest.invocationId,

            status: report.status,

            coverage: report.coverage,

            summary: report.summary,

            unlocatedRecords:
                report.unlocatedFindings.length

        }

    );


    console.log("\nCOBERTURA DE ESCANEOS\n");

    console.table(report.coverage);


    console.log("\nHALLAZGOS CONSOLIDADOS POR VERSIÓN\n");

    console.table(report.summary.map(item => ({

        version: item.version,

        scans: item.completedScans,

        occurrences:
            item.violationNodeOccurrences,

        grouped:
            item.groupedViolations,

        reviewOccurrences:
            item.reviewNodeOccurrences,

        groupedReview:
            item.groupedReviews,

        unlocatedViolations:
            item.unlocatedViolationNodes

    })));


    console.log("\nDETALLE DE GRUPOS\n");

    console.table(

        report.findings.map(finding => ({

            version: finding.version,

            category: finding.category,

            rule: finding.ruleId,

            target: JSON.stringify(finding.target),

            occurrences: finding.occurrenceCount,

            scenarios: finding.scenarios.length,

            devices: finding.devices.length

        }))

    );


    console.log(

        "\nRegistros sin ubicación:",

        report.unlocatedFindings.length

    );


    console.log("\nArchivos generados en:");

    console.log(outputDirectory);


    if (report.status === "PARTIAL") {

        process.exitCode = 1;

    }

}


main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
