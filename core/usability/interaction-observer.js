
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";


const INTERACTIVE_ELEMENTS =
    "a[href], button, input, textarea";

const MAX_CONTROLS = 30;


// Obtiene una representación de la interfaz.

export async function observeInterface(page) {

    const observationId = randomUUID();

    const handles = await page
        .locator(INTERACTIVE_ELEMENTS)
        .elementHandles();

    const controls = [];

    const references = new Map();


    try {

        for (const handle of handles) {

            if (controls.length >= MAX_CONTROLS) {

                break;

            }

            if (!(await handle.isVisible())) {

                continue;

            }


            const details = await handle.evaluate(element => {

                const compact = (value, limit = 150) =>

                    String(value ?? "")
                        .replace(/\s+/g, " ")
                        .trim()
                        .slice(0, limit);


                const tag = element.tagName.toLowerCase();

                const inputType = tag === "input"
                    ? element.type
                    : null;


                // Solo permitimos campos de texto
                // y controles de navegación básicos.

                if (

                    tag === "input" &&

                    !["text", "search", "email", "button", "submit"]
                        .includes(inputType)

                ) {

                    return null;

                }


                const labels = Array.from(
                    element.labels ?? []
                ).map(label => compact(label.innerText));


                const container = element.closest(
                    "article, fieldset"
                );


                const rectangle =
                    element.getBoundingClientRect();


                const insideViewport =

                    rectangle.bottom > 0 &&

                    rectangle.right > 0 &&

                    rectangle.top < window.innerHeight &&

                    rectangle.left < window.innerWidth;


                return {

                    tag,

                    inputType,

                    text: compact(

                        element.innerText ||

                        (
                            ["button", "submit"].includes(inputType)
                                ? element.value
                                : ""
                        )

                    ),

                    labels,

                    ariaLabel: compact(
                        element.getAttribute("aria-label")
                    ),

                    placeholder: compact(
                        element.getAttribute("placeholder")
                    ),

                    context: compact(
                        container?.innerText,
                        220
                    ),

                    readOnly: element.readOnly === true,

                    insideViewport

                };

            });


            if (!details) {

                continue;

            }


            const enabled = await handle.isEnabled();

            const controlId = `C${controls.length + 1}`;

            const allowedActions = [];


            if (enabled) {

                if (

                    details.tag === "button" ||

                    details.tag === "a" ||

                    ["button", "submit"].includes(
                        details.inputType
                    )

                ) {

                    allowedActions.push("click");

                } else if (!details.readOnly) {

                    allowedActions.push("fill");

                }

            }


            controls.push({

                controlId,

                ...details,

                enabled,

                allowedActions

            });


            references.set(controlId, {

                handle,

                allowedActions

            });

        }


        const visibleText = (

            await page.locator("body").innerText()

        ).trim().slice(0, 1800);


        return {

            observation: {

                type: "INTERFACE_OBSERVATION",

                observationId,

                observedAt: new Date().toISOString(),

                url: page.url(),

                title: await page.title(),

                visibleText,

                controls,

                controlsLimit: MAX_CONTROLS,

                limitations: [

                    "Se inspeccionan enlaces, botones y campos HTML básicos.",

                    "El texto puede estar fuera del viewport actual.",

                    "ariaLabel es un atributo observado, no el nombre accesible calculado.",

                    "La observación no demuestra conformidad con WCAG."

                ]

            },

            references

        };


    } catch (error) {

        await Promise.allSettled(

            handles.map(handle => handle.dispose())

        );

        throw error;


    } finally {

        const retained = new Set(

            Array.from(
                references.values(),
                item => item.handle
            )

        );


        await Promise.allSettled(

            handles
                .filter(handle => !retained.has(handle))
                .map(handle => handle.dispose())

        );

    }

}


// Libera las referencias internas de una observación.

export async function releaseObservation(snapshot) {

    if (!snapshot) {

        return;

    }

    await Promise.allSettled(

        Array.from(

            snapshot.references.values(),

            item => item.handle.dispose()

        )

    );


    snapshot.references.clear();

}


// Ejecuta una acción seleccionada por el agente.

export async function performInteraction(
    snapshot,
    request
) {

    const started = performance.now();


    const result = {

        type: "AGENT_INTERACTION",

        observationId: request.observationId,

        controlId: request.controlId,

        action: request.action,

        attempted: false,

        status: null,

        durationMs: null,

        error: null

    };


    try {

        if (

            request.observationId !==

            snapshot.observation.observationId

        ) {

            result.status = "REJECTED";

            result.error = "Observación desactualizada";

            return result;

        }


        const target = snapshot.references.get(
            request.controlId
        );


        if (!target) {

            result.status = "REJECTED";

            result.error = "Control desconocido";

            return result;

        }


        if (!target.allowedActions.includes(request.action)) {

            result.status = "REJECTED";

            result.error = "Acción no autorizada para el control";

            return result;

        }


        if (

            request.action === "fill" &&

            (
                typeof request.value !== "string" ||

                request.value.length > 120
            )

        ) {

            result.status = "REJECTED";

            result.error = "Valor de entrada inválido";

            return result;

        }


        if (

            !(await target.handle.isVisible()) ||

            !(await target.handle.isEnabled())

        ) {

            result.status = "REJECTED";

            result.error = "Control no disponible";

            return result;

        }


        result.attempted = true;


        if (request.action === "click") {

            await target.handle.click({

                timeout: 3000

            });

        } else {

            await target.handle.fill(

                request.value,

                { timeout: 3000 }

            );

        }


        result.status = "ACTION_COMPLETED";


    } catch (error) {

        result.status = "ERROR";

        result.error = error.message;


    } finally {

        result.durationMs = performance.now() - started;

    }


    return result;

}
