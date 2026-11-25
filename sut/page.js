
const products = [
    {
        id: "headphones",
        name: "Audífonos inalámbricos",
        price: 89900,
        alt: "Audífonos de diadema de color azul",
        drawing: `
            <path d="M40 100 V80 A60 60 0 0 1 160 80 V100"
                  fill="none" stroke="#2563eb" stroke-width="14"/>
            <rect x="28" y="85" width="32" height="65"
                  rx="12" fill="#2563eb"/>
            <rect x="140" y="85" width="32" height="65"
                  rx="12" fill="#2563eb"/>
        `
    },
    {
        id: "keyboard",
        name: "Teclado mecánico",
        price: 129900,
        alt: "Teclado mecánico negro con teclas grises",
        drawing: `
            <rect x="15" y="48" width="170" height="105"
                  rx="10" fill="#1e293b"/>
            ${Array.from({ length: 40 }, (_, i) => `
                <rect x="${25 + (i % 8) * 19}"
                      y="${58 + Math.floor(i / 8) * 17}"
                      width="15" height="12"
                      rx="2" fill="#94a3b8"/>
            `).join("")}
        `
    },
    {
        id: "mouse",
        name: "Ratón inalámbrico",
        price: 49900,
        alt: "Ratón inalámbrico blanco con rueda central",
        drawing: `
            <rect x="65" y="20" width="70" height="160"
                  rx="35" fill="#fff" stroke="#475569"
                  stroke-width="4"/>
            <path d="M100 20 V85"
                  stroke="#475569" stroke-width="3"/>
            <rect x="94" y="40" width="12" height="28"
                  rx="5" fill="#475569"/>
        `
    }
];

const money = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
});

function productImage(product) {

    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg"
             viewBox="0 0 200 200">
            <rect width="200" height="200"
                  rx="12" fill="#e2e8f0"/>
            ${product.drawing}
        </svg>
    `;

    return `data:image/svg+xml,${encodeURIComponent(svg)}`;

}

function renderProduct(product, improved) {

    return `
        <article class="product"
                 data-id="${product.id}"
                 data-name="${product.name}"
                 data-price="${product.price}">

            <img
                src="${productImage(product)}"
                width="200"
                height="200"
                ${improved ? `alt="${product.alt}"` : ""}
            >

            <h3>${product.name}</h3>

            <p class="price">
                ${money.format(product.price)}
            </p>

            ${improved
                ? `
                    <button class="add-button"
                            type="button"
                            data-add="${product.id}"
                            aria-label="Agregar ${product.name} al carrito">
                        Agregar al carrito
                    </button>
                `
                : `
                    <div class="add-button"
                         data-add="${product.id}">
                        +
                    </div>
                `
            }

        </article>
    `;

}

export function renderPage(improved) {

    const version = improved ? "1.0.1" : "1.0.0";

    return `
<!DOCTYPE html>

<html ${improved ? 'lang="es"' : ""}>

<head>
    <meta charset="UTF-8">
    <meta name="viewport"
          content="width=device-width, initial-scale=1.0">

    <title>UXA Store</title>

    <link rel="stylesheet" href="/styles.css">

    <script src="/app.js" defer></script>
</head>

<body class="${improved ? "improved" : "baseline"}"
      data-version="${version}">

    <header class="header">

        <a class="brand" href="#">
            UXA Store
        </a>

        <nav ${improved ? 'aria-label="Navegación principal"' : ""}>

            <a href="#catalog">
                ${improved ? "Productos" : "P"}
            </a>

            <a href="#cart">
                ${improved ? "Carrito" : "C"}
                (<span id="cart-count">0</span>)
            </a>

            <a href="#checkout">
                ${improved ? "Finalizar compra" : "F"}
            </a>

        </nav>

    </header>

    <main class="container">

        <h1>Encuentra tus accesorios favoritos</h1>

        <section id="catalog">

            <h2>Productos disponibles</h2>

            <div class="search-area">

                ${improved
                    ? '<label for="search">Buscar productos</label>'
                    : '<span>Buscar productos</span>'
                }

                <input id="search" type="text"
                       autocomplete="off">

            </div>

            <p id="search-status"
                ${improved ? 'role="status"' : ""}>
                3 productos disponibles
            </p>

            <div class="products">

                ${products.map(product =>
                    renderProduct(product, improved)
                ).join("")}

            </div>

        </section>

        <section id="cart">

            <h2>Carrito de compras</h2>

            <ul id="cart-items">
                <li>El carrito está vacío</li>
            </ul>

            <p>
                Total: <strong id="cart-total">$0</strong>
            </p>

            <button type="button" id="clear-cart">

                ${improved ? "Vaciar carrito" : "X"}

            </button>

            <p id="cart-status"
               ${improved ? 'role="status"' : ""}></p>

        </section>

        <section id="checkout">

            <h2>Finalizar compra</h2>

            ${improved
                ? "<p>Completa los campos obligatorios.</p>"
                : ""
            }

            <form id="checkout-form" novalidate>

                <div class="field">

                    ${improved
                        ? '<label for="customer-name">Nombre completo (obligatorio)</label>'
                        : '<span>Nombre</span>'
                    }

                    <input id="customer-name"
                           name="customerName"
                           type="text"
                           autocomplete="name"
                           ${improved
                               ? 'required aria-describedby="name-error"'
                               : ""
                           }>

                    <p class="field-error"
                       id="name-error"></p>

                </div>

                <div class="field">

                    ${improved
                        ? '<label for="customer-email">Correo electrónico (obligatorio)</label>'
                        : '<span>Correo</span>'
                    }

                    <input id="customer-email"
                           name="customerEmail"
                           type="email"
                           autocomplete="email"
                           ${improved
                               ? 'required aria-describedby="email-error"'
                               : ""
                           }>

                    <p class="field-error"
                       id="email-error"></p>

                </div>

                <button type="submit" id="submit-order">

                    ${improved ? "Confirmar compra" : "OK"}

                </button>

            </form>

            <p id="order-status"
               ${improved ? 'role="status"' : ""}></p>

        </section>

    </main>

    <footer>
        UXA Store · Laboratorio académico · Versión ${version}
    </footer>

</body>

</html>
    `;

}
