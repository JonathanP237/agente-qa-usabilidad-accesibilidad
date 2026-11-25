
export async function analyzePage(page) {

    const inventory = await page.evaluate(() => {

        // Normaliza los espacios de un texto.

        function cleanText(value) {

            return (value ?? "")
                .replace(/\s+/g, " ")
                .trim();

        }


        // Obtiene los elementos que coinciden con un selector.

        function select(selector) {

            return Array.from(
                document.querySelectorAll(selector)
            );

        }


        // Identificación básica de un elemento HTML.

        function identify(element) {

            return {

                tag: element.tagName.toLowerCase(),

                id: element.id || null,

                classes: Array.from(element.classList),

                text: cleanText(
                    element.innerText ?? element.textContent
                ).slice(0, 200)

            };

        }


        // Obtiene los estilos calculados por el navegador.

        function inspectStyles(element) {

            const style = window.getComputedStyle(element);

            return {

                color: style.color,

                backgroundColor: style.backgroundColor,

                fontSize: style.fontSize,

                fontWeight: style.fontWeight,

                display: style.display,

                visibility: style.visibility,

                outlineStyle: style.outlineStyle,

                outlineWidth: style.outlineWidth

            };

        }


        // Comprueba si el elemento tiene una caja visible.

        function hasVisibleBox(element) {

            const style = window.getComputedStyle(element);

            const bounds = element.getBoundingClientRect();

            return (

                bounds.width > 0 &&

                bounds.height > 0 &&

                style.display !== "none" &&

                style.visibility !== "hidden" &&

                style.visibility !== "collapse"

            );

        }


        // INFORMACIÓN DEL DOCUMENTO

        const documentInfo = {

            title: document.title,

            language:
                document.documentElement.getAttribute("lang"),

            declaredVersion:
                document.body.dataset.version ?? null,

            url: window.location.href,

            viewport: {

                width: window.innerWidth,

                height: window.innerHeight

            }

        };


        // ENCABEZADOS

        const headings = select(
            "h1, h2, h3, h4, h5, h6"
        ).map(element => ({

            ...identify(element),

            level: Number(element.tagName.slice(1)),

            visibleBox: hasVisibleBox(element)

        }));


        // IMÁGENES

        const images = select("img").map(element => ({

            id: element.id || null,

            alt: element.getAttribute("alt"),

            hasAlt: element.hasAttribute("alt"),

            visibleBox: hasVisibleBox(element),

            loaded:
                element.complete && element.naturalWidth > 0,

            width: element.naturalWidth,

            height: element.naturalHeight

        }));


        // FORMULARIOS

        const forms = select("form").map(element => ({

            ...identify(element),

            fieldCount: element.querySelectorAll(
                "input, select, textarea"
            ).length,

            noValidate: element.noValidate

        }));


        // CAMPOS DE ENTRADA

        const fields = select(
            'input:not([type="hidden"]), select, textarea'
        ).map(element => {

            const labels = Array.from(
                element.labels ?? []
            ).map(label =>
                cleanText(label.textContent)
            );

            const labelledBy = cleanText(
                element.getAttribute("aria-labelledby")
            );

            const referencedLabels = labelledBy
                .split(/\s+/)
                .filter(Boolean)
                .map(id => {

                    const reference =
                        document.getElementById(id);

                    return {

                        id,

                        exists: reference !== null,

                        text: cleanText(
                            reference?.textContent
                        )

                    };

                });

            return {

                tag: element.tagName.toLowerCase(),

                id: element.id || null,

                name: element.getAttribute("name"),

                type: element.getAttribute("type"),

                labels,

                ariaLabel:
                    element.getAttribute("aria-label"),

                ariaLabelledBy:
                    element.getAttribute("aria-labelledby"),

                referencedLabels,

                ariaDescribedBy:
                    element.getAttribute("aria-describedby"),

                placeholder:
                    element.getAttribute("placeholder"),

                required: element.required,

                disabled: element.disabled,

                tabIndex: element.tabIndex,

                visibleBox: hasVisibleBox(element),

                styles: inspectStyles(element)

            };

        });


        // CONTROLES INTERACTIVOS Y CANDIDATOS

        const controls = select(

            'button, a[href], input[type="button"], ' +

            'input[type="submit"], [role="button"], ' +

            '[tabindex], [onclick], [data-add]'

        ).map(element => ({

            ...identify(element),

            declaredRole: element.getAttribute("role"),

            ariaLabel: element.getAttribute("aria-label"),

            tabIndex: element.tabIndex,

            dataAdd: element.getAttribute("data-add"),

            disabled: element.matches(":disabled"),

            ariaDisabled:
                element.getAttribute("aria-disabled"),

            visibleBox: hasVisibleBox(element),

            styles: inspectStyles(element)

        }));


        // ENLACES

        const links = select("a[href]").map(element => ({

            ...identify(element),

            href: element.getAttribute("href"),

            ariaLabel: element.getAttribute("aria-label")

        }));


        // REGIONES SEMÁNTICAS

        const landmarks = select(

            "header, nav, main, footer, aside, " +

            '[role="navigation"], [role="main"], ' +

            '[role="banner"], [role="contentinfo"], ' +

            '[role="complementary"], [role="region"]'

        ).map(element => ({

            tag: element.tagName.toLowerCase(),

            id: element.id || null,

            declaredRole: element.getAttribute("role"),

            ariaLabel: element.getAttribute("aria-label")

        }));


        // MENSAJES DE ESTADO Y REGIONES DINÁMICAS

        const statusRegions = select(

            '[role="status"], [role="alert"], [aria-live], ' +

            '[id$="-status"], [id$="-error"]'

        ).map(element => ({

            ...identify(element),

            declaredRole: element.getAttribute("role"),

            ariaLive: element.getAttribute("aria-live"),

            ariaAtomic: element.getAttribute("aria-atomic")

        }));


        return {

            document: documentInfo,

            headings,

            images,

            forms,

            fields,

            controls,

            links,

            landmarks,

            statusRegions,
            // Inventario acotado de destinos observables para diseño WEB. Nunca lee valores de campos.
            webElements: select("[id], article, button, a, input, select, textarea, h1, h2, h3, [role=alert], [role=status]").slice(0,100).map(el=>({tag:el.tagName.toLowerCase(),id:el.id||null,text:el.matches("input,textarea,select")?null:cleanText(el.innerText??el.textContent).slice(0,160),visible:hasVisibleBox(el),name:el.getAttribute("name"),type:el.getAttribute("type"),attributes:Array.from(el.attributes).filter(a=>/^data-[a-z-]+$/.test(a.name)).slice(0,4).map(a=>({name:a.name,value:a.value.slice(0,80)})),options:el.tagName==="SELECT"?Array.from(el.options).slice(0,20).map(o=>({label:cleanText(o.textContent).slice(0,80),value:o.value.slice(0,80)})):null}))

        };

    });


    // Representación semántica obtenida con Playwright.

    const ariaSnapshot = await page
        .locator("body")
        .ariaSnapshot({ timeout: 5000 });


    // Resumen de observaciones estructurales.

    const summary = {

        headings: inventory.headings.length,

        images: inventory.images.length,

        imagesWithoutAlt: inventory.images.filter(
            image => !image.hasAlt
        ).length,

        imagesWithEmptyAlt: inventory.images.filter(
            image => image.alt === ""
        ).length,

        forms: inventory.forms.length,

        fields: inventory.fields.length,

        fieldsWithoutAssociatedHtmlLabel:
            inventory.fields.filter(
                field => field.labels.length === 0
            ).length,

        controls: inventory.controls.length,

        controlsOutsideSequentialFocusByTabIndex:
            inventory.controls.filter(
                control => control.tabIndex < 0
            ).length,

        links: inventory.links.length,

        landmarks: inventory.landmarks.length,

        statusRegionCandidates:
            inventory.statusRegions.length

    };


    return {

        type: "PAGE_ANALYSIS",

        status: "ANALYZED",

        analyzedAt: new Date().toISOString(),

        summary,

        inventory,

        ariaSnapshot,

        limitations: [

            "El inventario representa el estado actual del documento principal.",

            "No se comprueba todavía el recorrido real del foco mediante teclado.",

            "La ausencia de una etiqueta HTML no demuestra por sí sola la ausencia de un nombre accesible.",

            "Los estilos recopilados no constituyen una medición del contraste.",

            "No se evalúa la conformidad completa con WCAG.",

            "No se mide la satisfacción de usuarios reales."

        ]

    };

}
