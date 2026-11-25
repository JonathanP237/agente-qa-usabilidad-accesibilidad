import assert from "node:assert/strict";

async function readText(page, selector) {
    const value = await page
        .locator(selector)
        .textContent();
    return value?.trim() ?? null;
}
async function verifyEmptyCart(page) {
    assert.equal(
        await readText(page, "#cart-count"),
        "0",
        "El carrito debe estar inicialmente vacío"
    );
}
async function addKeyboard(page) {
    await verifyEmptyCart(page);
    await page
        .locator('[data-add="keyboard"]')
        .click();
    assert.equal(
        await readText(page, "#cart-count"),
        "1",
        "No se pudo preparar el carrito"
    );
}
// ESCENARIOS DE EVALUACIÓN
export const scenarios = [
    // ESCENARIO 1: PÁGINA INICIAL
    {
        id: "INITIAL",
        async prepare(page) {
            const visibleProducts = await page
                .locator(".product:visible")
                .count();
            assert.equal(visibleProducts, 3);
            await verifyEmptyCart(page);
            return {
                visibleProducts,
                cartCount: 0
            };
        }
    },
    // ESCENARIO 2: BÚSQUEDA CON RESULTADOS
    {
        id: "SEARCH",
        async prepare(page) {
            await page.locator("#search").fill("Teclado");
            const visibleProducts = await page
                .locator(".product:visible")
                .count();
            assert.equal(visibleProducts, 1);
            const product = await page
                .locator(".product:visible")
                .getAttribute("data-id");
            assert.equal(product, "keyboard");
            return {
                searchTerm: "Teclado",
                visibleProducts,
                product
            };
        }
    },
    // ESCENARIO 3: BÚSQUEDA SIN RESULTADOS
    {
        id: "EMPTY_SEARCH",
        async prepare(page) {
            await page.locator("#search")
                .fill("ProductoInexistente");
            const visibleProducts = await page
                .locator(".product:visible")
                .count();
            assert.equal(visibleProducts, 0);
            const message = await readText(
                page,
                "#search-status"
            );
            assert.equal(
                message,
                "No se encontraron productos"
            );
            return {
                visibleProducts,
                message
            };
        }
    },
    // ESCENARIO 4: CARRITO CON PRODUCTOS
    {
        id: "CART",
        async prepare(page) {
            await addKeyboard(page);
            return {
                cartCount: await readText(
                    page,
                    "#cart-count"
                ),
                cartTotal: await readText(
                    page,
                    "#cart-total"
                ),
                message: await readText(
                    page,
                    "#cart-status"
                )
            };
        }
    },
    // ESCENARIO 5: FORMULARIO INVÁLIDO
    {
        id: "INVALID_FORM",
        async prepare(page) {
            await addKeyboard(page);
            await page.locator("#customer-name")
                .fill("");
            await page.locator("#customer-email")
                .fill("correo-invalido");
            assert.equal(
                await readText(page, "#order-status"),
                ""
            );
            await page.locator("#submit-order").click();
            const message = await readText(
                page,
                "#order-status"
            );
            assert.ok(
                [
                    "Error",
                    "Revisa los campos que presentan errores."
                ].includes(message),
                "No se observó el rechazo esperado"
            );
            assert.equal(
                await readText(page, "#cart-count"),
                "1"
            );
            return {
                message,
                nameError: await readText(
                    page,
                    "#name-error"
                ),
                emailError: await readText(
                    page,
                    "#email-error"
                ),
                nameInvalid: await page
                    .locator("#customer-name")
                    .getAttribute("aria-invalid"),
                emailInvalid: await page
                    .locator("#customer-email")
                    .getAttribute("aria-invalid")
            };
        }
    },
    // ESCENARIO 6: COMPRA EXITOSA
    {
        id: "SUCCESS",
        async prepare(page) {
            await addKeyboard(page);
            await page.locator("#customer-name")
                .fill("Usuario de prueba");
            await page.locator("#customer-email")
                .fill("usuario@ejemplo.com");
            assert.equal(
                await readText(page, "#order-status"),
                ""
            );
            await page.locator("#submit-order").click();
            const cartCount = await readText(
                page,
                "#cart-count"
            );
            const message = await readText(
                page,
                "#order-status"
            );
            assert.equal(cartCount, "0");
            assert.ok(
                [
                    "OK",
                    "Compra simulada completada correctamente."
                ].includes(message),
                "No se observó el resultado de compra esperado"
            );
            assert.equal(
                await page.locator("#customer-name").inputValue(),
                ""
            );
            assert.equal(
                await page.locator("#customer-email").inputValue(),
                ""
            );
            return {
                cartCount,
                message
            };
        }
    }
];
