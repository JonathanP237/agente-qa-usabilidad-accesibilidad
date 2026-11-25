
import { performance } from "node:perf_hooks";


// Identifica el elemento que tiene actualmente el foco.

export async function inspectFocusedElement(
    page,
    targetSelector = null
) {

    return page.evaluate(selector => {

        const element = document.activeElement;

        // El foco no se encuentra en un control del documento.

        if (
            !element ||
            element === document.body ||
            element === document.documentElement
        ) {
            return null;
        }


        // Construye una ruta estructural del elemento.

        function getElementPath(node) {

            const parts = [];

            while (
                node &&
                node !== document.documentElement
            ) {

                const parent = node.parentElement;

                if (!parent) {
                    break;
                }

                const position = Array.from(
                    parent.children
                ).indexOf(node) + 1;

                parts.unshift(
                    `${node.localName}:nth-child(${position})`
                );

                node = parent;

            }

            return ["html", ...parts].join(" > ");

        }


        const style = window.getComputedStyle(element);

        const bounds = element.getBoundingClientRect();


        return {

            path: getElementPath(element),

            tag: element.tagName.toLowerCase(),

            id: element.id || null,

            text: (element.innerText ?? "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 200),

            declaredRole:
                element.getAttribute("role"),

            ariaLabel:
                element.getAttribute("aria-label"),

            dataAdd:
                element.getAttribute("data-add"),

            tabIndex: element.tabIndex,

            matchesFocusVisible:
                element.matches(":focus-visible"),

            matchesTarget: selector !== null
                ? element.matches(selector)
                : false,

            styles: {

                outlineStyle: style.outlineStyle,

                outlineWidth: style.outlineWidth,

                outlineColor: style.outlineColor,

                outlineOffset: style.outlineOffset,

                boxShadow: style.boxShadow,

                borderColor: style.borderColor,

                backgroundColor: style.backgroundColor,

                color: style.color

            },

            bounds: {

                x: bounds.x,

                y: bounds.y,

                width: bounds.width,

                height: bounds.height

            }

        };

    }, targetSelector);

}


// Registra el recorrido del foco mediante teclado.

export async function traceKeyboard(page, options = {}) {

    const {

        key = "Tab",

        maxSteps = 40,

        targetSelector = null,

        onStep = null

    } = options;


    if (!["Tab", "Shift+Tab"].includes(key)) {

        throw new Error(
            "Tecla de navegación no soportada"
        );

    }

    if (
        !Number.isInteger(maxSteps) ||
        maxSteps < 1 ||
        maxSteps > 200
    ) {

        throw new Error(
            "maxSteps debe ser un entero entre 1 y 200"
        );

    }

    if (targetSelector !== null) {

        const count = await page
            .locator(targetSelector)
            .count();

        if (count !== 1) {

            throw new Error(
                "El selector objetivo debe identificar un único elemento"
            );

        }

    }


    const initialFocus =
        await inspectFocusedElement(page);

    const steps = [];

    const visited = new Set();

    let stopReason = "LIMIT_REACHED";

    const startedAt = new Date().toISOString();

    const start = performance.now();


    for (let index = 1; index <= maxSteps; index++) {

        // Genera una pulsación real mediante Playwright.

        await page.keyboard.press(key);


        // Observa qué elemento recibió el foco.

        const focused = await inspectFocusedElement(
            page,
            targetSelector
        );


        const step = {

            step: index,

            key,

            focused,

            observedAt: new Date().toISOString()

        };


        steps.push(step);


        if (onStep) {

            await onStep(step);

        }


        if (!focused) {

            stopReason = "DOCUMENT_BOUNDARY";
            break;

        }


        if (focused.matchesTarget) {

            visited.add(focused.path);

            stopReason = "TARGET_REACHED";
            break;

        }


        if (visited.has(focused.path)) {

            stopReason = "REPEATED_FOCUS";
            break;

        }


        visited.add(focused.path);

    }


    return {

        status: "OBSERVED",

        key,

        startedAt,

        finishedAt: new Date().toISOString(),

        durationMs: performance.now() - start,

        initialFocus,

        stopReason,

        targetReached:
            stopReason === "TARGET_REACHED",

        totalKeyPresses: steps.length,

        uniqueFocusedElements: visited.size,

        steps,

        limitations: [

            "El recorrido comienza desde el foco actual.",

            "Solo se inspecciona el documento principal.",

            "Un foco repetido no demuestra por sí solo una trampa de teclado.",

            "Un límite alcanzado no demuestra que un control sea inaccesible.",

            "Los estilos del foco requieren interpretación visual."

        ]

    };

}


// Comprueba una activación mediante Enter o Espacio.

export async function probeKeyboardActivation(
    page,
    options
) {

    const {

        targetSelector,

        observableSelector,

        expectedAfter,

        activationKey = "Enter",

        maxSteps = 40

    } = options;


    if (!["Enter", "Space"].includes(activationKey)) {

        throw new Error(
            "Tecla de activación no soportada"
        );

    }

    if (
        typeof targetSelector !== "string" ||
        !targetSelector.trim()
    ) {

        throw new Error(
            "Se requiere un selector objetivo"
        );

    }

    if (typeof expectedAfter !== "string") {

        throw new Error(
            "El resultado esperado debe ser texto"
        );

    }


    const observable = page.locator(
        observableSelector
    );

    if (await observable.count() !== 1) {

        throw new Error(
            "El observable debe identificar un único elemento"
        );

    }


    const navigation = await traceKeyboard(page, {

        key: "Tab",

        maxSteps,

        targetSelector

    });


    const before = (
        await observable.textContent()
    )?.trim() ?? null;


    // Si no alcanzamos el control, no intentamos activarlo.

    if (!navigation.targetReached) {

        return {

            targetSelector,

            observableSelector,

            activationKey,

            reachability: "NOT_REACHED",

            activationStatus: "NOT_ATTEMPTED",

            before,

            after: null,

            expectedAfter,

            navigation

        };

    }


    // Activación exclusivamente mediante teclado.

    await page.keyboard.press(activationKey);


    const after = (
        await observable.textContent()
    )?.trim() ?? null;


    return {

        targetSelector,

        observableSelector,

        activationKey,

        reachability: "REACHED",

        activationStatus: before === expectedAfter
            ? "INCONCLUSIVE"
            : after === expectedAfter
                ? "PASSED"
                : "FAILED",

        before,

        after,

        expectedAfter,

        navigation

    };

}
