
import * as z from "zod/v4";

import { join } from "node:path";

import { readdir, readFile, lstat } from "node:fs/promises";

import {
    Sha256Schema
} from "../schemas/evidence.js";

import {
    DEFAULT_STORAGE_ROOT
} from "./plan-store.js";

import {
    loadExecution
} from "./execution-store.js";

import {
    loadDefects,
    assertExecutionUnsealed,
    assertNoTriageRegistry
} from "./defect-store.js";

import {
    requireExecutionDirectory,
    requireDirectory,
    requireRegularFile
} from "./execution-paths.js";

import {
    hashFile,
    hashObject
} from "../utils/hash.js";

import {
    writeJsonAtomic
} from "./json-storage.js";


// Contrato del manifiesto de integridad.

export const IntegrityManifestSchema = z.object({

    formatVersion: z.literal(1),

    executionId: z.uuid(),

    files: z.array(

        z.object({

            path: z.string().min(1),

            sha256: Sha256Schema

        }).strict()

    ).min(4)

}).strict();


// Comprueba que un directorio contiene únicamente
// los archivos esperados.

async function validateDirectoryInventory(
    directory,
    expectedNames
) {

    await requireDirectory(directory);

    const actualNames = await readdir(directory);

    const expected = new Set(expectedNames);

    if (

        actualNames.length !== expected.size ||

        actualNames.some(
            name => !expected.has(name)
        )

    ) {

        throw new Error(
            "El inventario de evidencias contiene archivos adicionales o faltantes"
        );

    }

}


// Construye el manifiesto a partir de los archivos reales.

async function buildIntegrityReport(
    executionId,
    storageRoot
) {

    const run = await loadExecution(

        executionId,

        storageRoot

    );

    const { execution, approval } = run;

    if (execution.status === "RUNNING") {

        throw new Error(
            "No se puede sellar una corrida activa"
        );

    }

    if (

        Date.parse(approval.approvedAt) >

        Date.parse(execution.startedAt)

    ) {

        throw new Error(
            "La aprobación es posterior al inicio de la corrida"
        );

    }

    const defects = await loadDefects(

        executionId,

        storageRoot

    );

    const directory =
        await requireExecutionDirectory(

            executionId,

            storageRoot

        );

    const artifactNames =
        execution.evidences.map(

            evidence =>
                evidence.artifactPath.split("/").at(-1)

        );

    const recordNames =
        execution.evidences.map(

            evidence => `${evidence.id}.json`

        );

    await validateDirectoryInventory(

        join(directory, "evidences"),

        artifactNames

    );

    await validateDirectoryInventory(

        join(directory, "evidence-records"),

        recordNames

    );

    const relativePaths = [

        "plan.json",

        "approval.json",

        "execution.json",

        "defects.json",

        ...execution.evidences.flatMap(evidence => [

            evidence.artifactPath,

            `evidence-records/${evidence.id}.json`

        ])

    ].sort();

    const files = [];

    for (const relativePath of relativePaths) {

        const absolutePath = join(

            directory,

            relativePath

        );

        await requireRegularFile(absolutePath);

        const sha256 = await hashFile(

            absolutePath

        );

        files.push({

            path: relativePath,

            sha256

        });

    }

    const manifest = IntegrityManifestSchema.parse({

        formatVersion: 1,

        executionId,

        files

    });

    const casesWithDefects = new Set(

        defects.flatMap(
            defect => defect.testCaseIds
        )

    );

    const untriagedFailedCaseIds =
        execution.results

            .filter(result =>

                result.status === "FAILED" &&

                !casesWithDefects.has(result.testCaseId)

            )

            .map(result => result.testCaseId);

    return {

        manifest,

        untriagedFailedCaseIds

    };

}


// Genera y guarda el manifiesto definitivo.

export async function sealExecution(
    executionId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const directory =
        await requireExecutionDirectory(

            executionId,

            storageRoot

        );

    await assertExecutionUnsealed(directory);
    await assertNoTriageRegistry(directory);

    const report = await buildIntegrityReport(

        executionId,

        storageRoot

    );

    await writeJsonAtomic(

        join(directory, "integrity.json"),

        report.manifest

    );

    return report;

}


// Verifica una corrida previamente sellada.

export async function verifyExecutionIntegrity(
    executionId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const directory =
        await requireExecutionDirectory(

            executionId,

            storageRoot

        );

    const manifestPath = join(directory, "integrity.json");
    await requireRegularFile(manifestPath);
    if ((await lstat(manifestPath)).size > 2 * 1024 * 1024) throw new Error("Manifiesto demasiado grande");
    const raw = JSON.parse(await readFile(manifestPath, "utf8"));
    if (raw?.formatVersion === 2) {
        const { createClosureService } = await import("../closure/closure-service.js");
        return createClosureService(storageRoot).verify({ executionId });
    }
    const stored = IntegrityManifestSchema.parse(raw);

    if (stored.executionId !== executionId) {

        throw new Error(
            "El manifiesto pertenece a otra corrida"
        );

    }

    const current = await buildIntegrityReport(

        executionId,

        storageRoot

    );

    if (

        hashObject(stored) !==

        hashObject(current.manifest)

    ) {

        throw new Error(
            "El manifiesto de integridad no coincide con los archivos actuales"
        );

    }

    return {

        valid: true,

        ...current

    };

}
