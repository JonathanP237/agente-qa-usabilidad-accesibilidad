
import { mkdir } from "node:fs/promises";
import { join } from "node:path";


// Captura evidencias de elementos reportados por axe-core.

export async function collectNodeEvidence(
    page,
    scan,
    {
        outputDirectory,
        filePrefix,
        maxCaptures = 8
    }
) {

    if (scan?.status !== "SCANNED") {

        throw new Error(
            "Se requiere un escaneo completado"
        );

    }

    if (!Array.isArray(scan.rawResults?.violations)) {

        throw new Error(
            "Resultados de infracciones inválidos"
        );

    }

    if (
        typeof filePrefix !== "string" ||
        !/^[a-zA-Z0-9._-]+$/.test(filePrefix)
    ) {

        throw new Error("Prefijo de archivo inválido");

    }

    if (
        !Number.isInteger(maxCaptures) ||
        maxCaptures < 1 ||
        maxCaptures > 100
    ) {

        throw new Error(
            "maxCaptures debe estar entre 1 y 100"
        );

    }


    const evidenceDirectory = join(
        outputDirectory,
        "nodes"
    );

    await mkdir(evidenceDirectory, {
        recursive: true
    });


    const records = [];

    const candidates = [];

    let attemptedCaptures = 0;


    // Recupera cada regla y sus respectivos nodos.

    for (
        const [ruleIndex, rule]
        of scan.rawResults.violations.entries()
    ) {

        for (
            const [nodeIndex, node]
            of rule.nodes.entries()
        ) {

            candidates.push({

                ruleIndex,

                nodeIndex,

                ruleId: rule.id,

                node

            });

        }

    }


    // Prioriza obtener una evidencia por regla antes
    // de capturar más nodos de esa misma regla.

    candidates.sort(

        (a, b) =>

            a.nodeIndex - b.nodeIndex ||

            a.ruleIndex - b.ruleIndex

    );


    for (const candidate of candidates) {

        const {
            ruleIndex,
            nodeIndex,
            ruleId,
            node
        } = candidate;


        const reference = {

            category: "violations",

            ruleId,

            ruleIndex,

            nodeIndex,

            target: node.target ?? null,

            impact: node.impact ?? null

        };


        // Esta versión admite únicamente selectores
        // simples del documento principal.

        if (
            !Array.isArray(node.target) ||
            node.target.length !== 1 ||
            typeof node.target[0] !== "string" ||
            !node.target[0].trim()
        ) {

            records.push({

                ...reference,

                status: "SKIPPED",

                reason: "UNSUPPORTED_TARGET",

                screenshot: null

            });

            continue;

        }


        if (attemptedCaptures >= maxCaptures) {

            records.push({

                ...reference,

                status: "SKIPPED",

                reason: "CAPTURE_LIMIT_REACHED",

                screenshot: null

            });

            continue;

        }


        const selector = node.target[0];


        try {

            // Verifica el selector en el DOM principal.

            const documentMatches = await page.evaluate(

                selector =>
                    document.querySelectorAll(selector)
                        .length,

                selector

            );


            if (documentMatches !== 1) {

                records.push({

                    ...reference,

                    status: "SKIPPED",

                    reason: documentMatches === 0
                        ? "NOT_FOUND"
                        : "AMBIGUOUS_TARGET",

                    matchedElements: documentMatches,

                    screenshot: null

                });

                continue;

            }


            const locator = page.locator(
                `css=${selector}`
            );


            const matches = await locator.count();

            if (matches !== 1) {

                records.push({

                    ...reference,

                    status: "SKIPPED",

                    reason: "LOCATOR_MISMATCH",

                    matchedElements: matches,

                    screenshot: null

                });

                continue;

            }


            if (!await locator.isVisible()) {

                records.push({

                    ...reference,

                    status: "SKIPPED",

                    reason: "NOT_VISIBLE",

                    screenshot: null

                });

                continue;

            }


            // Genera un nombre seguro y trazable.

            const fileName =

                `${filePrefix}-r${ruleIndex}` +

                `-n${nodeIndex}.png`;


            attemptedCaptures++;


            await locator.screenshot({

                path: join(
                    evidenceDirectory,
                    fileName
                ),

                timeout: 3000

            });


            records.push({

                ...reference,

                status: "CAPTURED",

                screenshot: `nodes/${fileName}`,

                capturedAt: new Date().toISOString(),

                capturePhase: "POST_SCAN_SAME_PAGE"

            });


        } catch (error) {

            records.push({

                ...reference,

                status: "ERROR",

                screenshot: null,

                error: error.message

            });

        }

    }


    const captured = records.filter(

        item => item.status === "CAPTURED"

    ).length;


    const skipped = records.filter(

        item => item.status === "SKIPPED"

    ).length;


    const errors = records.filter(

        item => item.status === "ERROR"

    ).length;


    return {

        type: "NODE_EVIDENCE_COLLECTION",

        status: skipped > 0 || errors > 0
            ? "PARTIAL"
            : "COMPLETE",

        generatedAt: new Date().toISOString(),

        summary: {

            candidates: candidates.length,

            attemptedCaptures,

            captured,

            skipped,

            errors,

            maxCaptures

        },

        records,

        limitations: [

            "Solo se capturan nodos de la categoría violations.",

            "No se soportan rutas anidadas de iframe o Shadow DOM.",

            "El desplazamiento necesario para capturar puede modificar el estado visual.",

            "Una captura posterior al escaneo no constituye una nueva ejecución de la regla.",

            "Las capturas no demuestran por sí solas el incumplimiento normativo."

        ]

    };

}
