
const improved =
    document.body.dataset.version === "1.0.1";

const products = Array.from(
    document.querySelectorAll(".product")
);

const cart = new Map();

const money = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
});

const search = document.getElementById("search");

const searchStatus =
    document.getElementById("search-status");

const cartCount =
    document.getElementById("cart-count");

const cartItems =
    document.getElementById("cart-items");

const cartTotal =
    document.getElementById("cart-total");

const cartStatus =
    document.getElementById("cart-status");

const form =
    document.getElementById("checkout-form");

const nameInput =
    document.getElementById("customer-name");

const emailInput =
    document.getElementById("customer-email");

const nameError =
    document.getElementById("name-error");

const emailError =
    document.getElementById("email-error");

const orderStatus =
    document.getElementById("order-status");


// BÚSQUEDA DE PRODUCTOS

search.addEventListener("input", () => {

    const query = search.value
        .trim()
        .toLowerCase();

    let visibleCount = 0;

    for (const product of products) {

        const matches = product.dataset.name
            .toLowerCase()
            .includes(query);

        product.hidden = !matches;

        if (matches) {
            visibleCount++;
        }

    }

    searchStatus.textContent = visibleCount === 0
        ? "No se encontraron productos"
        : `${visibleCount} productos disponibles`;

});


// ACTUALIZACIÓN DEL CARRITO

function renderCart() {

    let quantity = 0;

    let total = 0;

    cartItems.replaceChildren();

    for (const product of cart.values()) {

        quantity += product.quantity;

        total += product.price * product.quantity;

        const item = document.createElement("li");

        item.textContent =
            `${product.name} × ${product.quantity} - ` +
            money.format(product.price * product.quantity);

        cartItems.appendChild(item);

    }

    if (cart.size === 0) {

        const empty = document.createElement("li");

        empty.textContent = "El carrito está vacío";

        cartItems.appendChild(empty);

    }

    cartCount.textContent = String(quantity);

    cartTotal.textContent = money.format(total);

}


// AGREGAR PRODUCTOS

document.querySelectorAll("[data-add]")
    .forEach(control => {

        control.addEventListener("click", () => {

            const id = control.dataset.add;

            const product = products.find(
                item => item.dataset.id === id
            );

            if (!product) {
                return;
            }

            const existing = cart.get(id);

            if (existing) {

                existing.quantity++;

            } else {

                cart.set(id, {

                    name: product.dataset.name,

                    price: Number(product.dataset.price),

                    quantity: 1

                });

            }

            renderCart();

            cartStatus.textContent = improved
                ? `${product.dataset.name} agregado al carrito`
                : "OK";

        });

    });


// VACIAR EL CARRITO

document.getElementById("clear-cart")
    .addEventListener("click", () => {

        cart.clear();

        renderCart();

        cartStatus.textContent = improved
            ? "El carrito se ha vaciado"
            : "OK";

    });


// LIMPIAR MENSAJES DE ERROR

function clearErrors() {

    nameError.textContent = "";

    emailError.textContent = "";

    orderStatus.textContent = "";

    nameInput.removeAttribute("aria-invalid");

    emailInput.removeAttribute("aria-invalid");

}


// PROCESAR COMPRA SIMULADA

form.addEventListener("submit", event => {

    event.preventDefault();

    clearErrors();

    const name = nameInput.value.trim();

    const email = emailInput.value.trim();

    const invalidName = name.length === 0;

    const invalidEmail =
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    if (invalidName || invalidEmail) {

        if (improved) {

            if (invalidName) {

                nameError.textContent =
                    "Ingresa tu nombre completo.";

                nameInput.setAttribute(
                    "aria-invalid",
                    "true"
                );

            }

            if (invalidEmail) {

                emailError.textContent =
                    "Ingresa un correo válido, por ejemplo usuario@ejemplo.com.";

                emailInput.setAttribute(
                    "aria-invalid",
                    "true"
                );

            }

            orderStatus.textContent =
                "Revisa los campos que presentan errores.";

            if (invalidName) {
                nameInput.focus();
            } else {
                emailInput.focus();
            }

        } else {

            orderStatus.textContent = "Error";

        }

        return;

    }

    if (cart.size === 0) {

        orderStatus.textContent = improved
            ? "Agrega al menos un producto antes de comprar."
            : "Error";

        return;

    }

    cart.clear();

    renderCart();

    form.reset();

    cartStatus.textContent = "";

    orderStatus.textContent = improved
        ? "Compra simulada completada correctamente."
        : "OK";

});

renderCart();
