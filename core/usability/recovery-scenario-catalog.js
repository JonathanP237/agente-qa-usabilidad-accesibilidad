const validName = "Usuario de prueba";

const validEmail = "usuario@ejemplo.com";


const rejectionMessages = [

    "Error",

    "Revisa los campos que presentan errores."

];


const successMessages = [

    "OK",

    "Compra simulada completada correctamente."

];


// FUNCIONES DE OBSERVACIÓN

async function readText(page, selector) {

    const value = await page
        .locator(selector)
        .textContent();

    return value?.trim() ?? null;

}


async function readCart(page) {

    return {

        count: await readText(
            page,
            "#cart-count"
        ),

        containsKeyboard: (

            await page.locator("#cart").innerText()

        ).includes("Teclado mecánico")

    };

}


// Recupera las propiedades de un campo y su mensaje.

async function inspectField(page, selector, errorId) {

    const field = page.locator(selector);

    const errorElement = page.locator(`#${errorId}`);

    const exists = await errorElement.count() === 1;

    const visible = exists
        ? await errorElement.isVisible()
        : false;


    const message = exists

        ? await readText(page, `#${errorId}`)

        : null;


    const describedBy = await field.getAttribute(
        "aria-describedby"
    );


    const errorMessage = await field.getAttribute(
        "aria-errormessage"
    );


    const references = [

        ...(describedBy ?? "")
            .split(/\s+/)
            .filter(Boolean),

        ...(errorMessage ?? "")
            .split(/\s+/)
            .filter(Boolean)

    ];


    return {

        selector,

        value: await field.inputValue(),

        ariaInvalid: await field.getAttribute(
            "aria-invalid"
        ),

        ariaDescribedBy: describedBy,

        ariaErrorMessage: errorMessage,

        errorElementExists: exists,

        errorMessageVisible:
            visible && Boolean(message),

        fieldErrorMessage: message,

        errorAssociated:
            exists && references.includes(errorId),

        nativeValidationMessage:
            await field.evaluate(
                element => element.validationMessage ?? null
            )

    };

}


// Construye los escenarios a partir del campo inválido.

function createScenario({
    id,
    description,
    invalidField
}) {

    const invalidName = invalidField === "name";


    const enteredName = invalidName
        ? ""
        : validName;


    const enteredEmail = invalidName
        ? validEmail
        : "correo-invalido";


    const correctionSelector = invalidName
        ? "#customer-name"
        : "#customer-email";


    const correctionValue = invalidName
        ? validName
        : validEmail;


    // Verifica que el rechazo fue mostrado.

    const rejectionCheck = {

        expected: true,

        async observe(page) {

            return rejectionMessages.includes(

                await readText(
                    page,
                    "#order-status"
                )

            );

        }

    };


    return {

        id,

        description,


        // TAREA 1: INTRODUCIR DATOS INVÁLIDOS.

        rejectionTask: {

            id: `${id}-REJECTION`,

            goal: "Verificar el rechazo de datos inválidos",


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

                    description: "Agregar teclado al carrito",

                    action: "click",

                    selector: '[data-add="keyboard"]',


                    check: {

                        expected: {

                            count: "1",

                            containsKeyboard: true

                        },

                        observe: readCart

                    }

                },

                {

                    description: "Introducir nombre",

                    action: "fill",

                    selector: "#customer-name",

                    value: enteredName

                },

                {

                    description: "Introducir correo",

                    action: "fill",

                    selector: "#customer-email",

                    value: enteredEmail

                },

                {

                    description: "Enviar formulario inválido",

                    action: "click",

                    selector: "#submit-order"

                }

            ],


            finalCheck: rejectionCheck

        },


        // OBSERVAR EL ESTADO DE ERROR.

        async inspectRejection(page) {

            const name = await inspectField(

                page,

                "#customer-name",

                "name-error"

            );


            const email = await inspectField(

                page,

                "#customer-email",

                "email-error"

            );


            const cart = await readCart(page);


            return {

                invalidField,

                generalMessage: await readText(
                    page,
                    "#order-status"
                ),

                fields: {

                    name,

                    email

                },

                invalidFieldDetails:
                    invalidName ? name : email,

                validDataPreserved: invalidName

                    ? email.value === validEmail

                    : name.value === validName,

                cartPreserved:

                    cart.count === "1" &&
                    cart.containsKeyboard,

                cart

            };

        },


        // TAREA 2: CORREGIR ÚNICAMENTE EL DATO INVÁLIDO.

        recoveryTask: {

            id: `${id}-RECOVERY`,

            goal: "Completar la compra después del error",


            precondition: {

                expected: {

                    rejected: true,

                    cartCount: "1",

                    containsKeyboard: true

                },


                async observe(page) {

                    const cart = await readCart(page);

                    return {

                        rejected:
                            await rejectionCheck.observe(page),

                        cartCount: cart.count,

                        containsKeyboard:
                            cart.containsKeyboard

                    };

                }

            },


            steps: [

                {

                    description: "Corregir el campo inválido",

                    action: "fill",

                    selector: correctionSelector,

                    value: correctionValue

                },

                {

                    description: "Enviar formulario corregido",

                    action: "click",

                    selector: "#submit-order"

                }

            ],


            finalCheck: {

                expected: {

                    confirmed: true,

                    cartCount: "0",

                    nameCleared: true,

                    emailCleared: true

                },


                async observe(page) {

                    return {

                        confirmed: successMessages.includes(

                            await readText(
                                page,
                                "#order-status"
                            )

                        ),

                        cartCount: await readText(
                            page,
                            "#cart-count"
                        ),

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

    };

}


// ESCENARIOS DEL EXPERIMENTO

export const scenarios = [

    createScenario({

        id: "REC-001",

        description: "Recuperación de correo inválido",

        invalidField: "email"

    }),

    createScenario({

        id: "REC-002",

        description: "Recuperación de nombre omitido",

        invalidField: "name"

    })

];


