
export const GOAL_ID = "GOAL-CART-001";


// Definición formal del objetivo.

export const GOAL_DEFINITION = Object.freeze({

    id: GOAL_ID,

    description:
        "Agregar exactamente un teclado mecánico al carrito",

    expectedInitialCount: 0,

    expectedFinalCount: 1,

    expectedProduct: "Teclado mecánico"

});


// Captura el estado real del carrito.

export async function observeGoalState(page, targetUrl) {

    const observedAt = new Date().toISOString();

    try {

        // Obtenemos ambas observaciones en una misma
        // operación sobre el DOM.

        const state = await page.evaluate(() => {

            const counters =
                document.querySelectorAll("#cart-count");

            const carts =
                document.querySelectorAll("#cart");

            return {

                url: window.location.href,

                counterMatches: counters.length,

                cartMatches: carts.length,

                countText:
                    counters[0]?.innerText?.trim() ?? null,

                cartText:
                    carts[0]?.innerText?.trim() ?? null

            };

        });


        const actual = new URL(state.url);

        const expected = new URL(targetUrl);


        // Se permite navegar entre secciones
        // de la misma página mediante fragmentos #.

        if (

            actual.origin !== expected.origin ||

            actual.pathname !== expected.pathname ||

            actual.search !== expected.search

        ) {

            throw new Error(
                "La página no corresponde al sistema esperado"
            );

        }


        if (

            state.counterMatches !== 1 ||

            state.cartMatches !== 1

        ) {

            throw new Error(
                "No se encontraron controles únicos del carrito"
            );

        }


        if (

            typeof state.countText !== "string" ||

            !/^\d+$/.test(state.countText)

        ) {

            throw new Error(
                "Contador del carrito inválido"
            );

        }


        const cartCount = Number(state.countText);


        if (!Number.isSafeInteger(cartCount)) {

            throw new Error(
                "Cantidad del carrito inválida"
            );

        }


        if (typeof state.cartText !== "string") {

            throw new Error(
                "Contenido del carrito no disponible"
            );

        }


        const normalizedText = state.cartText

            .normalize("NFC")

            .replace(/\s+/g, " ");


        return {

            status: "OBSERVED",

            observedAt,

            url: state.url,

            cartCount,

            expectedProductPresent:

                normalizedText.includes(
                    GOAL_DEFINITION.expectedProduct
                ),

            cartText: normalizedText.slice(0, 400),

            error: null

        };


    } catch (error) {

        return {

            status: "ERROR",

            observedAt,

            cartCount: null,

            expectedProductPresent: null,

            cartText: null,

            error: error.message

        };

    }

}


// Construye una respuesta uniforme.

function result(status, goalVerified, reason, initial, final) {

    return {

        type: "GOAL_VERIFICATION",

        status,

        goalVerified,

        reason,

        initial,

        final,

        verifiedAt: new Date().toISOString()

    };

}


// Comprueba que una observación sea válida.

function validState(state) {

    return (

        state?.status === "OBSERVED" &&

        Number.isSafeInteger(state.cartCount) &&

        state.cartCount >= 0 &&

        typeof state.expectedProductPresent === "boolean"

    );

}


// Evalúa independientemente el objetivo.

export function evaluateGoal({

    goalId,

    initial,

    final,

    completedInteractions

}) {

    if (!goalId) {

        return result(

            "NOT_CONFIGURED",

            null,

            "No se definió un objetivo verificable",

            initial,

            final

        );

    }


    if (goalId !== GOAL_ID) {

        throw new Error("Objetivo desconocido");

    }


    if (!validState(initial) || !validState(final)) {

        return result(

            "INCONCLUSIVE",

            null,

            "Las observaciones necesarias no están disponibles",

            initial,

            final

        );

    }


    // Verifica que el objetivo no estuviera cumplido
    // antes de que el agente comenzara a interactuar.

    if (

        initial.cartCount !==
            GOAL_DEFINITION.expectedInitialCount ||

        initial.expectedProductPresent !== false

    ) {

        return result(

            "INCONCLUSIVE",

            null,

            "No se cumple la precondición inicial",

            initial,

            final

        );

    }


    // No atribuye el resultado al agente si no
    // existen interacciones completadas.

    if (

        !Number.isInteger(completedInteractions) ||

        completedInteractions < 1

    ) {

        return result(

            "INCONCLUSIVE",

            null,

            "No existen interacciones completadas",

            initial,

            final

        );

    }


    // Detecta información contradictoria.

    if (

        final.cartCount === 0 &&

        final.expectedProductPresent === true

    ) {

        return result(

            "INCONCLUSIVE",

            null,

            "El contador y el contenido del carrito son inconsistentes",

            initial,

            final

        );

    }


    // Comprobación independiente del resultado.

    const achieved =

        final.cartCount ===
            GOAL_DEFINITION.expectedFinalCount &&

        final.expectedProductPresent === true;


    return result(

        achieved ? "VERIFIED" : "NOT_ACHIEVED",

        achieved,

        achieved

            ? "El carrito contiene el producto y la cantidad esperados"

            : "El contenido del carrito no satisface el objetivo",

        initial,

        final

    );

}
