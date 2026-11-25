
import * as z from "zod/v4";

import { join } from "node:path";

import { lstat } from "node:fs/promises";

import {
    DEFAULT_STORAGE_ROOT
} from "./plan-store.js";

import {
    readJson
} from "./json-storage.js";


// Comprueba que la ruta corresponde a un directorio real.

export async function requireDirectory(path) {

    const information = await lstat(path);

    if (
        !information.isDirectory() ||
        information.isSymbolicLink()
    ) {

        throw new Error(
            "Se esperaba un directorio sin enlaces simbólicos"
        );

    }

    return path;

}


// Comprueba que la ruta corresponde a un archivo regular.

export async function requireRegularFile(path) {

    const information = await lstat(path);

    if (
        !information.isFile() ||
        information.isSymbolicLink()
    ) {

        throw new Error(
            "Se esperaba un archivo regular"
        );

    }

    return path;

}


// Construye la ruta de una corrida.

export function getExecutionDirectory(
    executionId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    z.uuid().parse(executionId);

    return join(
        storageRoot,
        "executions",
        executionId
    );

}


// Verifica los directorios de una corrida existente.

export async function requireExecutionDirectory(
    executionId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const directory = getExecutionDirectory(
        executionId,
        storageRoot
    );

    await requireDirectory(storageRoot);

    await requireDirectory(
        join(storageRoot, "executions")
    );

    await requireDirectory(directory);

    return directory;

}


// Lee y valida un archivo JSON regular.

export async function readRegularJson(
    path,
    schema
) {

    await requireRegularFile(path);

    return readJson(path, schema);

}
