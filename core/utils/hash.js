
import { createHash } from "node:crypto";

import { readFile } from "node:fs/promises";


// Serializa objetos JSON de forma determinista.

export function canonicalJson(value) {

    const activeObjects = new WeakSet();

    function serialize(current) {

        if (current === null) {

            return "null";

        }

        if (
            typeof current === "string" ||
            typeof current === "boolean"
        ) {

            return JSON.stringify(current);

        }

        if (typeof current === "number") {

            if (!Number.isFinite(current)) {

                throw new TypeError(
                    "JSON no admite números no finitos"
                );

            }

            return JSON.stringify(current);

        }

        if (typeof current !== "object") {

            throw new TypeError(
                "El valor no es compatible con JSON"
            );

        }

        if (activeObjects.has(current)) {

            throw new TypeError(
                "No se permiten referencias circulares"
            );

        }

        activeObjects.add(current);

        try {

            if (Array.isArray(current)) {

                const items = Array.from(
                    current,
                    item => serialize(item)
                );

                return `[${items.join(",")}]`;

            }

            const prototype = Object.getPrototypeOf(current);

            if (
                prototype !== Object.prototype &&
                prototype !== null
            ) {

                throw new TypeError(
                    "Solo se permiten objetos JSON simples"
                );

            }

            const keys = Object.keys(current).sort();

            const properties = keys.map(key => {

                return (
                    JSON.stringify(key) +
                    ":" +
                    serialize(current[key])
                );

            });

            return `{${properties.join(",")}}`;

        } finally {

            activeObjects.delete(current);

        }

    }

    return serialize(value);

}


// Calcula el SHA-256 de un texto UTF-8.

export function hashText(text) {

    if (typeof text !== "string") {

        throw new TypeError(
            "Se esperaba una cadena de texto"
        );

    }

    return createHash("sha256")
        .update(text, "utf8")
        .digest("hex");

}


// Calcula el SHA-256 de un valor JSON normalizado.

export function hashObject(value) {

    return hashText(
        canonicalJson(value)
    );

}


// Calcula el SHA-256 de los bytes de un archivo.

export async function hashFile(filePath) {

    const content = await readFile(filePath);

    return createHash("sha256")
        .update(content)
        .digest("hex");

}
