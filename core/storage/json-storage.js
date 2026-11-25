
import {
    mkdir,
    readFile,
    open,
    rename,
    rm
} from "node:fs/promises";

import {
    dirname,
    resolve
} from "node:path";

import {
    randomUUID
} from "node:crypto";

import {
    canonicalJson
} from "../utils/hash.js";


// Guarda un valor JSON mediante un archivo temporal.

export async function writeJsonAtomic(filePath, value) {

    const normalized = canonicalJson(value);

    const content = JSON.stringify(
        JSON.parse(normalized),
        null,
        2
    ) + "\n";

    const targetPath = resolve(filePath);

    const directory = dirname(targetPath);

    await mkdir(directory, {
        recursive: true
    });

    const temporaryPath =
        `${targetPath}.${randomUUID()}.tmp`;

    const handle = await open(
        temporaryPath,
        "wx"
    );

    try {

        try {

            await handle.writeFile(
                content,
                "utf8"
            );

        } finally {

            await handle.close();

        }

        await rename(
            temporaryPath,
            targetPath
        );

    } finally {

        await rm(temporaryPath, {
            force: true
        });

    }

    return targetPath;

}


// Lee un archivo JSON y opcionalmente lo valida.

export async function readJson(filePath, schema) {

    const content = await readFile(
        filePath,
        "utf8"
    );

    const value = JSON.parse(content);

    if (schema) {

        return schema.parse(value);

    }

    return value;

}
