
import AxeBuilder from "@axe-core/playwright";

import { performance } from "node:perf_hooks";


// Etiquetas de reglas correspondientes al alcance WCAG A y AA.

export const WCAG_TAGS = Object.freeze([

    "wcag2a",

    "wcag2aa",

    "wcag21a",

    "wcag21aa",

    "wcag22aa"

]);


// Categorías de resultados generadas por axe-core.

const RESULT_CATEGORIES = [

    "violations",

    "passes",

    "incomplete",

    "inapplicable"

];


// Resume los resultados sin confundir reglas con elementos.

export function summarizeAccessibilityResults(results) {

    for (const category of RESULT_CATEGORIES) {

        if (!Array.isArray(results?.[category])) {

            throw new TypeError(
                `Categoría de resultados inválida: ${category}`
            );

        }

    }


    const categories = {};

    const distinctRuleIds = new Set();


    for (const category of RESULT_CATEGORIES) {

        const rules = results[category];

        for (const rule of rules) {

            distinctRuleIds.add(rule.id);

        }

        categories[category] = {

            ruleCount: rules.length,

            nodeOccurrences: rules.reduce(

                (total, rule) =>
                    total + rule.nodes.length,

                0

            )

        };

    }


    // Distribución del impacto de los nodos con infracciones.

    const impactCounts = {

        critical: 0,

        serious: 0,

        moderate: 0,

        minor: 0,

        unknown: 0

    };


    for (const violation of results.violations) {

        for (const node of violation.nodes) {

            const impact = node.impact;

            if (

                ["critical", "serious", "moderate", "minor"]
                    .includes(impact)

            ) {

                impactCounts[impact]++;

            } else {

                impactCounts.unknown++;

            }

        }

    }


    return {

        distinctReportedRules: distinctRuleIds.size,

        categories,

        impactCounts,

        hasViolations:
            results.violations.length > 0,

        requiresReview:
            results.incomplete.length > 0

    };

}


// Organiza la información de una infracción.

export function normalizeViolation(violation) {

    return {

        ruleId: violation.id,

        impact: violation.impact ?? null,

        description: violation.description,

        help: violation.help,

        helpUrl: violation.helpUrl,

        tags: [...violation.tags],


        // Conserva las etiquetas normativas originales.

        wcagCriterionTags: violation.tags.filter(

            tag => /^wcag\d{3,}$/.test(tag)

        ),


        affectedNodeCount: violation.nodes.length,


        affectedNodes: violation.nodes.map(node => ({

            target: node.target,

            html: node.html,

            impact: node.impact ?? null,

            failureSummary:
                node.failureSummary ?? null,

            any: node.any ?? [],

            all: node.all ?? [],

            none: node.none ?? []

        }))

    };

}


// Ejecuta un escaneo real de accesibilidad.

export async function scanAccessibility(page) {

    const startedAt = new Date().toISOString();

    const start = performance.now();


    // Construye y ejecuta el escaneo.

    const rawResults = await new AxeBuilder({ page })

        .withTags([...WCAG_TAGS])

        .analyze();


    const summary =
        summarizeAccessibilityResults(rawResults);


    const violations =
        rawResults.violations.map(normalizeViolation);


    // Garantiza una representación JSON serializable.

    const originalResults = JSON.parse(
        JSON.stringify(rawResults)
    );


    return {

        type: "ACCESSIBILITY_SCAN",

        status: "SCANNED",

        standard: "WCAG 2.2",

        targetLevel: "AA",

        selectedTags: [...WCAG_TAGS],

        url: rawResults.url,

        startedAt,

        finishedAt: new Date().toISOString(),

        durationMs: performance.now() - start,


        engine: {

            name: rawResults.testEngine.name,

            version: rawResults.testEngine.version

        },


        summary,

        violations,

        rawResults: originalResults,


        limitations: [

            "El escaneo representa únicamente el estado evaluado de la página.",

            "Las reglas automatizadas no cubren todos los criterios WCAG 2.2.",

            "Los resultados incomplete requieren evaluación adicional.",

            "Una página sin infracciones detectadas no necesariamente cumple WCAG.",

            "Las ocurrencias de nodos no equivalen a defectos únicos.",

            "La usabilidad y la satisfacción requieren métodos complementarios."

        ]

    };

}
