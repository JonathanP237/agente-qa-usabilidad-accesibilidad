
import {
    test,
    before,
    after
} from "node:test";

import assert from "node:assert/strict";

import { chromium } from "playwright";

import {
    inspectFocusedElement,
    traceKeyboard,
    probeKeyboardActivation
} from "../../core/browser/keyboard-analyzer.js";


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


// Crea una página aislada para cada prueba.

async function createPage(t, html) {

    const context = await browser.newContext();

    t.after(async () => {

        await context.close();

    });

    const page = await context.newPage();

    page.setDefaultTimeout(5000);

    await page.setContent(html);

    return page;

}


// Documento reutilizable para probar activaciones.

const workingButton = `

    <button id="add"
            onclick="
                document.getElementById('count').textContent = '1'
            ">

        Agregar producto

    </button>

    <span id="count">0</span>

`;


// IT-034

test("Registra el orden real de navegación mediante Tab", async t => {

    const page = await createPage(t, `

        <button id="first">Primero</button>

        <input id="second">

        <button id="third">Tercero</button>

    `);

    const result = await traceKeyboard(page, {

        maxSteps: 3

    });

    assert.deepEqual(

        result.steps.map(
            step => step.focused?.id
        ),

        ["first", "second", "third"]

    );

    assert.equal(
        result.uniqueFocusedElements,
        3
    );

});


// IT-035

test("Permite recorrer los controles en sentido inverso", async t => {

    const page = await createPage(t, `

        <button id="first">Primero</button>

        <button id="second">Segundo</button>

    `);

    await page.keyboard.press("Tab");

    await page.keyboard.press("Tab");

    const result = await traceKeyboard(page, {

        key: "Shift+Tab",

        maxSteps: 1

    });

    assert.equal(

        result.initialFocus.id,

        "second"

    );

    assert.equal(

        result.steps[0].focused.id,

        "first"

    );

});


// IT-036

test("No fuerza la activación de un control inalcanzable mediante Tab", async t => {

    const page = await createPage(t, `

        <button id="other">Otro botón</button>

        <div id="add"
             onclick="
                document.getElementById('count').textContent = '1'
             ">

            Agregar producto

        </div>

        <span id="count">0</span>

    `);

    const result = await probeKeyboardActivation(
        page,
        {

            targetSelector: "#add",

            observableSelector: "#count",

            expectedAfter: "1",

            activationKey: "Enter",

            maxSteps: 10

        }
    );

    assert.equal(

        result.reachability,

        "NOT_REACHED"

    );

    assert.equal(

        result.activationStatus,

        "NOT_ATTEMPTED"

    );

    assert.equal(

        result.after,

        null

    );

    assert.equal(

        await page.locator("#count").textContent(),

        "0"

    );

});


// IT-037

test("Comprueba la activación de un botón mediante Enter", async t => {

    const page = await createPage(
        t,
        workingButton
    );

    const result = await probeKeyboardActivation(
        page,
        {

            targetSelector: "#add",

            observableSelector: "#count",

            expectedAfter: "1",

            activationKey: "Enter"

        }
    );

    assert.equal(

        result.reachability,

        "REACHED"

    );

    assert.equal(

        result.activationStatus,

        "PASSED"

    );

    assert.equal(result.before, "0");

    assert.equal(result.after, "1");

});


// IT-038

test("Comprueba la activación de un botón mediante Espacio", async t => {

    const page = await createPage(
        t,
        workingButton
    );

    const result = await probeKeyboardActivation(
        page,
        {

            targetSelector: "#add",

            observableSelector: "#count",

            expectedAfter: "1",

            activationKey: "Space"

        }
    );

    assert.equal(

        result.activationStatus,

        "PASSED"

    );

    assert.equal(result.before, "0");

    assert.equal(result.after, "1");

});


// IT-039

test("Identifica una activación que no produce el resultado esperado", async t => {

    const page = await createPage(t, `

        <button id="add">

            Agregar producto

        </button>

        <span id="count">0</span>

    `);

    const result = await probeKeyboardActivation(
        page,
        {

            targetSelector: "#add",

            observableSelector: "#count",

            expectedAfter: "1",

            activationKey: "Enter"

        }
    );

    assert.equal(

        result.reachability,

        "REACHED"

    );

    assert.equal(

        result.activationStatus,

        "FAILED"

    );

    assert.equal(result.after, "0");

});


// IT-040

test("Respeta el límite máximo de pulsaciones", async t => {

    const page = await createPage(t, `

        <button id="first">Primero</button>

        <button id="second">Segundo</button>

        <button id="third">Tercero</button>

    `);

    const result = await traceKeyboard(page, {

        targetSelector: "#third",

        maxSteps: 1

    });

    assert.equal(

        result.stopReason,

        "LIMIT_REACHED"

    );

    assert.equal(

        result.targetReached,

        false

    );

    assert.equal(

        result.totalKeyPresses,

        1

    );

});


// IT-041

test("Recopila las propiedades CSS del indicador de foco", async t => {

    const page = await createPage(t, `

        <style>

            #first:focus {

                outline: none;

                box-shadow: none;

            }

            #second:focus {

                outline: 3px solid rgb(0, 0, 0);

            }

        </style>

        <button id="first">Primero</button>

        <button id="second">Segundo</button>

    `);

    await page.keyboard.press("Tab");

    const first = await inspectFocusedElement(page);

    assert.equal(first.id, "first");

    assert.equal(

        first.styles.outlineStyle,

        "none"

    );


    await page.keyboard.press("Tab");

    const second = await inspectFocusedElement(page);

    assert.equal(second.id, "second");

    assert.equal(

        second.styles.outlineStyle,

        "solid"

    );

    assert.equal(

        second.styles.outlineWidth,

        "3px"

    );

});


// IT-042

test("No aprueba una activación cuando el resultado esperado ya existía", async t => {

    const page = await createPage(t, `

        <button id="add">

            Agregar producto

        </button>

        <span id="count">1</span>

    `);

    const result = await probeKeyboardActivation(
        page,
        {

            targetSelector: "#add",

            observableSelector: "#count",

            expectedAfter: "1",

            activationKey: "Enter"

        }
    );

    assert.equal(

        result.activationStatus,

        "INCONCLUSIVE"

    );

    assert.equal(result.before, "1");

    assert.equal(result.after, "1");

});
