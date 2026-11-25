
import { test } from "node:test";

import assert from "node:assert/strict";

import {
    mkdtemp,
    writeFile,
    rm
} from "node:fs/promises";

import { tmpdir } from "node:os";

import { join } from "node:path";

import {
    canonicalJson,
    hashText,
    hashObject,
    hashFile
} from "../../core/utils/hash.js";


// UT-049

test("Calcula correctamente un SHA-256 conocido", () => {

    const expected =
        "ba7816bf8f01cfea414140de5dae2223" +
        "b00361a396177a9cb410ff61f20015ad";

    assert.equal(
        hashText("abc"),
        expected
    );

});


// UT-050

test("Calcula el hash de los bytes de un archivo", async t => {

    const directory = await mkdtemp(
        join(tmpdir(), "uxa-hash-")
    );

    t.after(async () => {

        await rm(directory, {
            recursive: true,
            force: true
        });

    });

    const file = join(
        directory,
        "evidence.txt"
    );

    await writeFile(
        file,
        "abc",
        "utf8"
    );

    assert.equal(
        await hashFile(file),
        hashText("abc")
    );

    await writeFile(
        file,
        "abc\n",
        "utf8"
    );

    assert.notEqual(
        await hashFile(file),
        hashText("abc")
    );

});


// UT-051

test("Normaliza el orden de propiedades incluso en objetos internos", () => {

    const first = {

        name: "Accesibilidad",

        scope: {
            page: "/login",
            browser: "Chromium"
        },

        id: "PLAN-001"

    };

    const second = {

        id: "PLAN-001",

        scope: {
            browser: "Chromium",
            page: "/login"
        },

        name: "Accesibilidad"

    };

    assert.equal(
        canonicalJson(first),
        canonicalJson(second)
    );

    assert.equal(
        hashObject(first),
        hashObject(second)
    );

});


// UT-052

test("Conserva el orden de los arreglos", () => {

    const first = ["Abrir", "Ingresar"];

    const second = ["Ingresar", "Abrir"];

    assert.notEqual(
        hashObject(first),
        hashObject(second)
    );

});


// UT-053

test("Detecta modificaciones en el contenido de un plan", () => {

    const original = {

        id: "PLAN-001",

        minimumPassRate: 95

    };

    const modified = {

        ...original,

        minimumPassRate: 80

    };

    assert.notEqual(
        hashObject(original),
        hashObject(modified)
    );

});


// UT-054

test("Diferencia valores JSON de distintos tipos", () => {

    assert.notEqual(
        hashObject({ value: 1 }),
        hashObject({ value: "1" })
    );

    assert.notEqual(
        hashObject({ value: true }),
        hashObject({ value: "true" })
    );

});


// UT-055

test("Rechaza valores incompatibles con JSON", () => {

    assert.throws(
        () => canonicalJson(undefined),
        TypeError
    );

    assert.throws(
        () => canonicalJson({ value: NaN }),
        TypeError
    );

    assert.throws(
        () => canonicalJson({ value: Infinity }),
        TypeError
    );

    assert.throws(
        () => canonicalJson(new Date()),
        TypeError
    );

});


// UT-056

test("Rechaza objetos con referencias circulares", () => {

    const object = {};

    object.reference = object;

    assert.throws(
        () => canonicalJson(object),
        TypeError
    );

});
