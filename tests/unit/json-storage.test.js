
import { test } from "node:test";

import assert from "node:assert/strict";

import * as z from "zod/v4";

import {
    mkdtemp,
    readFile,
    writeFile,
    readdir,
    rm
} from "node:fs/promises";

import { tmpdir } from "node:os";

import { join } from "node:path";

import {
    writeJsonAtomic,
    readJson
} from "../../core/storage/json-storage.js";


// Función auxiliar para aislar cada prueba.

async function createTestDirectory(t) {

    const directory = await mkdtemp(
        join(tmpdir(), "uxa-storage-")
    );

    t.after(async () => {

        await rm(directory, {
            recursive: true,
            force: true
        });

    });

    return directory;

}


// UT-057

test("Guarda y recupera correctamente un objeto JSON", async t => {

    const directory =
        await createTestDirectory(t);

    const file = join(
        directory,
        "plan.json"
    );

    const original = {

        id: "PLAN-001",

        name: "Evaluación de accesibilidad",

        active: true,

        criteria: ["WCAG22-1.4.3"]

    };

    await writeJsonAtomic(
        file,
        original
    );

    const recovered = await readJson(file);

    assert.deepEqual(
        recovered,
        original
    );

});


// UT-058

test("Crea automáticamente los directorios necesarios", async t => {

    const directory =
        await createTestDirectory(t);

    const file = join(
        directory,
        "plans",
        "PLAN-001",
        "plan.json"
    );

    await writeJsonAtomic(
        file,
        { id: "PLAN-001" }
    );

    assert.deepEqual(
        await readJson(file),
        { id: "PLAN-001" }
    );

});


// UT-059

test("Reemplaza el contenido sin dejar archivos temporales", async t => {

    const directory =
        await createTestDirectory(t);

    const file = join(
        directory,
        "plan.json"
    );

    await writeJsonAtomic(
        file,
        { version: 1 }
    );

    await writeJsonAtomic(
        file,
        { version: 2 }
    );

    assert.deepEqual(
        await readJson(file),
        { version: 2 }
    );

    const files = await readdir(directory);

    assert.deepEqual(
        files,
        ["plan.json"]
    );

});


// UT-060

test("Conserva el archivo anterior si el nuevo valor es inválido", async t => {

    const directory =
        await createTestDirectory(t);

    const file = join(
        directory,
        "plan.json"
    );

    await writeJsonAtomic(
        file,
        { version: 1 }
    );

    const original = await readFile(
        file,
        "utf8"
    );

    await assert.rejects(

        () => writeJsonAtomic(file, {
            version: undefined
        }),

        TypeError

    );

    assert.equal(
        await readFile(file, "utf8"),
        original
    );

});


// UT-061

test("Rechaza archivos con contenido JSON corrupto", async t => {

    const directory =
        await createTestDirectory(t);

    const file = join(
        directory,
        "invalid.json"
    );

    await writeFile(
        file,
        '{"id":',
        "utf8"
    );

    await assert.rejects(
        () => readJson(file),
        SyntaxError
    );

});


// UT-062

test("Valida la información recuperada mediante Zod", async t => {

    const directory =
        await createTestDirectory(t);

    const file = join(
        directory,
        "plan.json"
    );

    const schema = z.object({

        id: z.string(),

        version: z.number().int()

    }).strict();

    await writeJsonAtomic(
        file,
        {
            id: "PLAN-001",
            version: 1
        }
    );

    const valid = await readJson(
        file,
        schema
    );

    assert.equal(
        valid.version,
        1
    );

    await writeJsonAtomic(
        file,
        {
            id: "PLAN-001",
            version: "incorrecta"
        }
    );

    await assert.rejects(

        () => readJson(file, schema),

        z.ZodError

    );

});
