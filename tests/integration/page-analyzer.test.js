
import {
    test,
    before,
    after
} from "node:test";

import assert from "node:assert/strict";

import { chromium } from "playwright";

import {
    analyzePage
} from "../../core/browser/page-analyzer.js";


let browser;


// Inicia el navegador antes de las pruebas.

before(async () => {

    browser = await chromium.launch({

        headless: true

    });

});


// Cierra el navegador al finalizar.

after(async () => {

    if (browser) {

        await browser.close();

    }

});


// Crea una página independiente para cada prueba.

async function createPage(t, html) {

    const context = await browser.newContext();

    t.after(async () => {

        await context.close();

    });

    const page = await context.newPage();

    await page.setContent(html);

    return page;

}


// IT-029

test("Identifica el título, idioma y jerarquía de encabezados", async t => {

    const page = await createPage(t, `

        <!DOCTYPE html>

        <html lang="es">

        <head>
            <title>Aplicación de prueba</title>
        </head>

        <body>

            <h1>Productos</h1>

            <h2>Accesorios</h2>

        </body>

        </html>

    `);

    const result = await analyzePage(page);

    assert.equal(
        result.status,
        "ANALYZED"
    );

    assert.equal(
        result.inventory.document.title,
        "Aplicación de prueba"
    );

    assert.equal(
        result.inventory.document.language,
        "es"
    );

    assert.deepEqual(

        result.inventory.headings.map(
            heading => heading.level
        ),

        [1, 2]

    );

});


// IT-030

test("Diferencia imágenes con alt ausente, vacío y declarado", async t => {

    const page = await createPage(t, `

        <img id="missing">

        <img id="decorative" alt="">

        <img id="informative" alt="Teclado">

    `);

    const result = await analyzePage(page);

    assert.equal(
        result.summary.images,
        3
    );

    assert.equal(
        result.summary.imagesWithoutAlt,
        1
    );

    assert.equal(
        result.summary.imagesWithEmptyAlt,
        1
    );

    assert.equal(
        result.inventory.images[0].alt,
        null
    );

    assert.equal(
        result.inventory.images[2].alt,
        "Teclado"
    );

});


// IT-031

test("Identifica etiquetas HTML y atributos ARIA en campos", async t => {

    const page = await createPage(t, `

        <label for="name">Nombre</label>

        <input id="name">

        <span>Correo</span>

        <input id="email">

        <input id="search"
               aria-label="Buscar productos">

    `);

    const result = await analyzePage(page);

    const fields = result.inventory.fields;

    assert.deepEqual(
        fields[0].labels,
        ["Nombre"]
    );

    assert.deepEqual(
        fields[1].labels,
        []
    );

    assert.equal(
        fields[2].ariaLabel,
        "Buscar productos"
    );

    assert.equal(
        result.summary.fieldsWithoutAssociatedHtmlLabel,
        2
    );

});


// IT-032

test("Diferencia botones nativos y controles genéricos", async t => {

    const page = await createPage(t, `

        <div id="generic" data-add="item">
            Agregar
        </div>

        <button id="native">
            Agregar
        </button>

    `);

    const result = await analyzePage(page);

    const generic = result.inventory.controls.find(
        control => control.id === "generic"
    );

    const native = result.inventory.controls.find(
        control => control.id === "native"
    );

    assert.equal(generic.tag, "div");

    assert.equal(generic.tabIndex, -1);

    assert.equal(native.tag, "button");

    assert.equal(native.tabIndex, 0);

});


// IT-033

test("Recupera estilos calculados y semántica de regiones dinámicas", async t => {

    const page = await createPage(t, `

        <style>

            button {
                color: rgb(255, 255, 255);
                background-color: rgb(29, 78, 216);
            }

        </style>

        <button id="submit">
            Confirmar compra
        </button>

        <p id="cart-status" role="status">
            Producto agregado
        </p>

        <p id="order-status">
            OK
        </p>

    `);

    const result = await analyzePage(page);

    const button = result.inventory.controls.find(
        control => control.id === "submit"
    );

    assert.equal(

        button.styles.color,

        "rgb(255, 255, 255)"

    );

    assert.equal(

        button.styles.backgroundColor,

        "rgb(29, 78, 216)"

    );

    assert.equal(

        result.inventory.statusRegions[0].declaredRole,

        "status"

    );

    assert.equal(

        result.inventory.statusRegions[1].declaredRole,

        null

    );

    assert.match(

        result.ariaSnapshot,

        /button "Confirmar compra"/

    );

});
