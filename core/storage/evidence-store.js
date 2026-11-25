
import { join } from "node:path";

import {
    randomUUID,
    createHash
} from "node:crypto";

import {
    writeFile,
    rm
} from "node:fs/promises";

import {
    EvidenceSchema,
    EvidenceType
} from "../schemas/evidence.js";

import {
    TestExecutionSchema
} from "../schemas/test-execution.js";

import {
    DEFAULT_STORAGE_ROOT
} from "./plan-store.js";

import {
    hashObject,
    hashFile
} from "../utils/hash.js";

import {
    writeJsonAtomic
} from "./json-storage.js";

import {
    requireDirectory,
    requireRegularFile,
    requireExecutionDirectory,
    readRegularJson
} from "./execution-paths.js";

import * as z from "zod/v4";


// Extensiones utilizadas para cada tipo de evidencia.

const extensions = Object.freeze({

    SCREENSHOT: "png",

    JSON_REPORT: "json",

    HTML_SNAPSHOT: "html",

    LOG: "txt",

    VIDEO: "webm",

    MANUAL_RECORD: "json",

    METRIC: "json"

});


// Guarda una evidencia física y sus metadatos.

export async function saveEvidence(
    input,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const {

        executionId,

        testCaseId,

        type,

        source,

        producer,

        description,

        content,

        metadata = {}

    } = input;

    const directory =
        await requireExecutionDirectory(
            executionId,
            storageRoot
        );

    const execution = await readRegularJson(

        join(directory, "execution.json"),

        TestExecutionSchema

    );

    if (
        execution.id !== executionId ||
        execution.status !== "RUNNING"
    ) {

        throw new Error(
            "La corrida no está disponible para capturar evidencias"
        );

    }

    if (!execution.results.some(
        result => result.testCaseId === testCaseId
    )) {

        throw new Error(
            "El caso no pertenece a la corrida"
        );

    }

    EvidenceType.parse(type);

    if (
        typeof content !== "string" &&
        !Buffer.isBuffer(content)
    ) {

        throw new TypeError(
            "La evidencia debe contener texto o bytes"
        );

    }

    const bytes = Buffer.from(content);

    const id = randomUUID();

    const fileName = `${id}.${extensions[type]}`;

    const evidenceDirectory = join(
        directory,
        "evidences"
    );

    const recordsDirectory = join(
        directory,
        "evidence-records"
    );

    await requireDirectory(evidenceDirectory);

    await requireDirectory(recordsDirectory);

    const evidence = EvidenceSchema.parse({

        id,

        executionId,

        testCaseId,

        type,

        source,

        producer,

        description,

        artifactPath: `evidences/${fileName}`,

        sha256: createHash("sha256")
            .update(bytes)
            .digest("hex"),

        capturedAt: new Date().toISOString(),

        metadata

    });

    const filePath = join(
        evidenceDirectory,
        fileName
    );

    const recordPath = join(
        recordsDirectory,
        `${id}.json`
    );

    // wx evita sobrescribir una evidencia existente.

    await writeFile(filePath, bytes, {
        flag: "wx"
    });

    try {

        await writeJsonAtomic(
            recordPath,
            evidence
        );

    } catch (error) {

        await rm(filePath, {
            force: true
        });

        throw error;

    }

    return evidence;

}


// Recupera el registro de una evidencia.

export async function loadEvidence(
    executionId,
    evidenceId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    z.uuid().parse(evidenceId);

    const directory =
        await requireExecutionDirectory(
            executionId,
            storageRoot
        );

    const recordsDirectory = join(
        directory,
        "evidence-records"
    );

    await requireDirectory(recordsDirectory);

    const evidence = await readRegularJson(

        join(
            recordsDirectory,
            `${evidenceId}.json`
        ),

        EvidenceSchema

    );

    if (
        evidence.id !== evidenceId ||
        evidence.executionId !== executionId
    ) {

        throw new Error(
            "La identidad de la evidencia no coincide"
        );

    }

    return evidence;

}


// Comprueba los metadatos y el archivo físico.

export async function verifyEvidence(
    executionId,
    input,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const evidence = EvidenceSchema.parse(input);

    const stored = await loadEvidence(
        executionId,
        evidence.id,
        storageRoot
    );

    if (
        hashObject(evidence) !==
        hashObject(stored)
    ) {

        throw new Error(
            "Los metadatos de la evidencia fueron modificados"
        );

    }

    const expectedPath =
        `evidences/${stored.id}.${extensions[stored.type]}`;

    if (stored.artifactPath !== expectedPath) {

        throw new Error(
            "Ruta de evidencia inconsistente"
        );

    }

    const directory =
        await requireExecutionDirectory(
            executionId,
            storageRoot
        );

    await requireDirectory(
        join(directory, "evidences")
    );

    const filePath = join(
        directory,
        expectedPath
    );

    await requireRegularFile(filePath);

    const actualHash = await hashFile(filePath);

    if (actualHash !== stored.sha256) {

        throw new Error(
            "La evidencia fue modificada: SHA-256 no coincide"
        );

    }

    return stored;

}
