
import {
    test,
    before,
    after
} from "node:test";

import assert from "node:assert/strict";

import { chromium } from "playwright";

import {
    mkdtemp,
    readFile,
    rm
} from "node:fs/promises";

import { tmpdir } from "node:os";

import { join } from "node:path";

import {
    scanAccessibility
} from "../../core/browser/accessibility-scanner.js";

import {
    collectNodeEvidence
} from "../../core/browser/node-evidence-collector.js";


let browser;


before(async () => {

    browser = await chromium.launch({
        headless: true
    });

});


after(async () => {

    if (browser) {

        await browser.close();

    }

});


// Prepara una página y un directorio temporal.

async function setup(t, html) {

    const context = await browser.newContext();

    t.after(async () => {

        await context.close();

    });


    const directory = await mkdtemp(

        join(tmpdir(), "uxa-node-evidence-")

    );


    t.after(async () => {

        await rm(directory, {

            recursive: true,

            force: true

        });

    });


    const page = await context.newPage();

    await page.setContent(`

        <!DOCTYPE html>

        <html lang="es">

        <head>

            <title>Prueba de evidencias</title>

        </head>

        <body>

            <main>

                <h1>Aplicación de prueba</h1>

                ${html}

            </main>

        </body>

        </html>

    `);


    return {

        page,

        directory,

        options: {

            outputDirectory: directory,

            filePrefix: "fixture",

            maxCaptures: 8

        }

    };

}


// Construye una regla sintética para escenarios
// específicos de localización y manejo de errores.

function createRule(id, targets) {

    return {

        id,

        nodes: targets.map(target => ({

            target,

            impact: "serious"

        }))

    };

}


function createScan(rules) {

    return {

        status: "SCANNED",

        rawResults: {

            violations: rules

        }

    };

}


// IT-054

test("Genera una captura PNG de un nodo detectado realmente por axe-core", async t => {

    const imageSource =

        "data:image/svg+xml," +

        encodeURIComponent(`

            <svg xmlns="http://www.w3.org/2000/svg"
                 width="80"
                 height="80">

                <rect width="80"
                      height="80"
                      fill="blue"/>

            </svg>

        `);


    const {
        page,
        directory,
        options
    } = await setup(t, `

        <img id="product-image"
             src="${imageSource}"
             width="80"
             height="80">

    `);


    // Ejecución real de axe-core.

    const scan = await scanAccessibility(page);


    const result = await collectNodeEvidence(

        page,

        scan,

        options

    );


    const evidence = result.records.find(

        item =>

            item.ruleId === "image-alt" &&

            item.target.includes("#product-image")

    );


    assert.ok(evidence);

    assert.equal(evidence.status, "CAPTURED");


    // Comprueba que el archivo existe y contiene
    // la firma correspondiente al formato PNG.

    const content = await readFile(

        join(directory, evidence.screenshot)

    );


    assert.equal(

        content.subarray(0, 8).toString("hex"),

        "89504e470d0a1a0a"

    );


    assert.ok(content.length > 8);

});


// IT-055

test("Omite selectores inexistentes, ambiguos, ocultos o no soportados", async t => {

    const {
        page,
        options
    } = await setup(t, `

        <button class="duplicate">Uno</button>

        <button class="duplicate">Dos</button>

        <button id="hidden" hidden>Oculto</button>

    `);


    const scan = createScan([

        createRule("fixture-rule", [

            ["#missing"],

            [".duplicate"],

            ["#hidden"],

            ["iframe", "#inside"]

        ])

    ]);


    const result = await collectNodeEvidence(

        page,

        scan,

        options

    );


    assert.equal(result.status, "PARTIAL");

    assert.equal(result.summary.captured, 0);

    assert.equal(result.summary.skipped, 4);

    assert.equal(result.summary.errors, 0);


    assert.deepEqual(

        result.records.map(item => item.reason),

        [

            "NOT_FOUND",

            "AMBIGUOUS_TARGET",

            "NOT_VISIBLE",

            "UNSUPPORTED_TARGET"

        ]

    );


    assert.ok(

        result.records.every(

            item => item.screenshot === null

        )

    );

});


// IT-056

test("Respeta el límite de capturas y distribuye evidencias entre reglas", async t => {

    const {
        page,
        options
    } = await setup(t, `

        <button id="first">Primero</button>

        <button id="second">Segundo</button>

        <button id="third">Tercero</button>

    `);


    const scan = createScan([

        createRule("rule-a", [

            ["#first"],

            ["#second"]

        ]),

        createRule("rule-b", [

            ["#third"]

        ])

    ]);


    const result = await collectNodeEvidence(

        page,

        scan,

        {

            ...options,

            maxCaptures: 2

        }

    );


    assert.equal(result.summary.candidates, 3);

    assert.equal(result.summary.attemptedCaptures, 2);

    assert.equal(result.summary.captured, 2);

    assert.equal(result.summary.skipped, 1);


    const captured = result.records.filter(

        item => item.status === "CAPTURED"

    );


    assert.deepEqual(

        captured.map(item => item.ruleId),

        ["rule-a", "rule-b"]

    );


    const skipped = result.records.find(

        item => item.status === "SKIPPED"

    );


    assert.equal(

        skipped.reason,

        "CAPTURE_LIMIT_REACHED"

    );

});


// IT-057

test("Registra un selector inválido y continúa recopilando evidencias", async t => {

    const {
        page,
        options
    } = await setup(t, `

        <button id="valid">Botón válido</button>

    `);


    const scan = createScan([

        createRule("fixture-rule", [

            ["["],

            ["#valid"]

        ])

    ]);


    const result = await collectNodeEvidence(

        page,

        scan,

        options

    );


    assert.equal(result.status, "PARTIAL");

    assert.equal(result.summary.errors, 1);

    assert.equal(result.summary.captured, 1);

    assert.equal(result.records[0].status, "ERROR");

    assert.equal(result.records[0].screenshot, null);

    assert.equal(result.records[1].status, "CAPTURED");

});


// IT-058

test("Rechaza la recopilación cuando el escaneo no se completó", async t => {

    const {
        page,
        options
    } = await setup(t, `

        <button>Comprar</button>

    `);


    await assert.rejects(

        () => collectNodeEvidence(

            page,

            {

                status: "ERROR"

            },

            options

        ),

        /Se requiere un escaneo completado/

    );

});
