// Funciones auxiliares de observación.

async function readText(page, selector) {

    const text = await page
        .locator(selector)
        .textContent();

    return text?.trim() ?? null;

}


async function visibleProducts(page) {

    return page.locator(".product:visible")
        .evaluateAll(elements =>

            elements.map(element =>
                element.getAttribute("data-id")
            )

        );

}


// Precondición reutilizable para el carrito.

const emptyCart = {

    expected: "0",

    observe: page => readText(
        page,
        "#cart-count"
    )

};


// Verifica que se haya agregado el teclado.

const keyboardInCart = {

    expected: {

        count: "1",

        containsKeyboard: true

    },


    async observe(page) {

        const cartText = await page
            .locator("#cart")
            .innerText();


        return {

            count: await readText(
                page,
                "#cart-count"
            ),

            containsKeyboard:
                cartText.includes("Teclado mecánico")

        };

    }

};


// DEFINICIÓN DE TAREAS

export const tasks = [

    // USA-001: buscar un producto.

    {

        id: "USA-001",

        goal: "Encontrar el teclado mecánico",


        precondition: {

            expected: {

                search: "",

                visibleCount: 3

            },


            async observe(page) {

                return {

                    search: await page
                        .locator("#search")
                        .inputValue(),

                    visibleCount: (
                        await visibleProducts(page)
                    ).length

                };

            }

        },


        steps: [

            {

                description: "Buscar Teclado",

                action: "fill",

                selector: "#search",

                value: "Teclado"

            }

        ],


        finalCheck: {

            expected: ["keyboard"],

            observe: visibleProducts

        }

    },


    // USA-002: agregar un producto.

    {

        id: "USA-002",

        goal: "Agregar el teclado al carrito",

        precondition: emptyCart,


        steps: [

            {

                description: "Agregar teclado",

                action: "click",

                selector: '[data-add="keyboard"]'

            }

        ],


        finalCheck: keyboardInCart

    },


    // USA-003: completar una compra simulada.

    {

        id: "USA-003",

        goal: "Completar la compra simulada del teclado",


        precondition: {

            expected: {

                cartCount: "0",

                orderStatus: ""

            },


            async observe(page) {

                return {

                    cartCount: await readText(
                        page,
                        "#cart-count"
                    ),

                    orderStatus: await readText(
                        page,
                        "#order-status"
                    )

                };

            }

        },


        steps: [

            {

                description: "Agregar teclado",

                action: "click",

                selector: '[data-add="keyboard"]',

                check: keyboardInCart

            },

            {

                description: "Introducir nombre",

                action: "fill",

                selector: "#customer-name",

                value: "Usuario de prueba"

            },

            {

                description: "Introducir correo",

                action: "fill",

                selector: "#customer-email",

                value: "usuario@ejemplo.com"

            },

            {

                description: "Confirmar compra",

                action: "click",

                selector: "#submit-order"

            }

        ],


        finalCheck: {

            expected: {

                cartCount: "0",

                orderConfirmed: true,

                nameCleared: true,

                emailCleared: true

            },


            async observe(page) {

                const message = await readText(
                    page,
                    "#order-status"
                );


                return {

                    cartCount: await readText(
                        page,
                        "#cart-count"
                    ),

                    orderConfirmed: [

                        "OK",

                        "Compra simulada completada correctamente."

                    ].includes(message),

                    nameCleared: (
                        await page
                            .locator("#customer-name")
                            .inputValue()
                    ) === "",

                    emailCleared: (
                        await page
                            .locator("#customer-email")
                            .inputValue()
                    ) === ""

                };

            }

        }

    }

];


