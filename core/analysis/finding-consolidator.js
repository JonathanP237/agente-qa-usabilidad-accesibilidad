
import { createHash } from "node:crypto";


// Categorías que serán consolidadas.

const CATEGORIES = [
    "violations",
    "incomplete"
];


// Verifica que exista un selector utilizable.

function validTarget(target) {

    return Array.isArray(target) &&
        target.length > 0 &&
        target.every(item =>

            typeof item === "string"
                ? item.trim().length > 0
                : validTarget(item)

        );

}


// Genera un identificador determinista para el grupo.

function createGroupId(key) {

    return createHash("sha256")
        .update(key, "utf8")
        .digest("hex");

}


// Recupera o crea las métricas de una versión.

function getVersionMetrics(versions, version) {

    if (!versions.has(version)) {

        versions.set(version, {

            version,

            completedScans: 0,

            errorOperations: 0,

            violationRuleOccurrences: 0,

            violationNodeOccurrences: 0,

            reviewRuleOccurrences: 0,

            reviewNodeOccurrences: 0,

            groupedViolations: 0,

            groupedReviews: 0,

            unlocatedViolationNodes: 0,

            unlocatedReviewNodes: 0

        });

    }

    return versions.get(version);

}


// Consolida los resultados de varios escaneos.

export function consolidateFindings(scans) {

    if (!Array.isArray(scans)) {

        throw new TypeError(
            "Se esperaba un arreglo de escaneos"
        );

    }


    const groups = new Map();

    const versions = new Map();

    const processedScans = new Set();

    const errors = [];

    const unlocatedFindings = [];


    for (const scan of scans) {

        // Identificación mínima del escaneo.

        for (const field of [

            "invocationId",

            "version",

            "targetUrl",

            "device",

            "scenarioId",

            "sourceReport"

        ]) {

            if (
                typeof scan?.[field] !== "string" ||
                !scan[field].trim()
            ) {

                throw new Error(
                    `Campo de escaneo inválido: ${field}`
                );

            }

        }


        const scanKey = JSON.stringify([

            scan.invocationId,

            scan.version,

            scan.targetUrl,

            scan.device,

            scan.scenarioId

        ]);


        if (processedScans.has(scanKey)) {

            throw new Error(
                "Escaneo duplicado"
            );

        }

        processedScans.add(scanKey);


        const metrics = getVersionMetrics(

            versions,

            scan.version

        );


        // Los errores técnicos no representan
        // escaneos sin infracciones.

        if (scan.status === "ERROR") {

            metrics.errorOperations++;

            errors.push({

                version: scan.version,

                device: scan.device,

                scenarioId: scan.scenarioId,

                sourceReport: scan.sourceReport,

                scanAttempted:
                    scan.scanAttempted ?? false,

                failedStage:
                    scan.failedStage ?? null,

                error: scan.error ?? null

            });

            continue;

        }


        if (scan.status !== "SCANNED") {

            throw new Error(
                `Estado de escaneo desconocido: ${scan.status}`
            );

        }


        if (
            typeof scan.engine?.version !== "string" ||
            !scan.engine.version.trim()
        ) {

            throw new Error(
                "Versión del motor no disponible"
            );

        }


        metrics.completedScans++;


        for (const category of CATEGORIES) {

            const rules = scan.rawResults?.[category];

            if (!Array.isArray(rules)) {

                throw new Error(
                    `Categoría inválida: ${category}`
                );

            }


            const isViolation =
                category === "violations";


            for (
                const [ruleIndex, rule] of rules.entries()
            ) {

                if (
                    typeof rule.id !== "string" ||
                    !rule.id.trim() ||
                    !Array.isArray(rule.nodes)
                ) {

                    throw new Error(
                        "Resultado de regla inválido"
                    );

                }


                if (isViolation) {

                    metrics.violationRuleOccurrences++;

                } else {

                    metrics.reviewRuleOccurrences++;

                }


                // Conserva la procedencia de cada observación.

                const reference = {

                    invocationId: scan.invocationId,

                    version: scan.version,

                    device: scan.device,

                    scenarioId: scan.scenarioId,

                    viewport: scan.viewport ?? null,

                    sourceReport: scan.sourceReport,

                    screenshot: scan.screenshot ?? null,

                    category,

                    ruleId: rule.id,

                    ruleIndex

                };


                // Conserva las reglas sin nodos localizados.

                if (rule.nodes.length === 0) {

                    unlocatedFindings.push({

                        ...reference,

                        reason: "NO_NODES_REPORTED"

                    });

                }


                for (
                    const [nodeIndex, node]
                    of rule.nodes.entries()
                ) {

                    if (isViolation) {

                        metrics.violationNodeOccurrences++;

                    } else {

                        metrics.reviewNodeOccurrences++;

                    }



                    const observation = {

                        ...reference,

                        nodeIndex,

                        target: node.target ?? null,

                        html: node.html ?? null,

                        impact: node.impact ?? null,

                        failureSummary:
                            node.failureSummary ?? null,

                        nodeEvidence:

                            scan.nodeEvidence?.records?.find(

                                record =>

                                    record.category === category &&

                                    record.ruleId === rule.id &&

                                    record.ruleIndex === ruleIndex &&

                                    record.nodeIndex === nodeIndex

                            ) ?? null

                    };



                    // No inventa identidades cuando
                    // no se puede localizar el elemento.

                    if (!validTarget(node.target)) {

                        unlocatedFindings.push({

                            ...observation,

                            reason: "INVALID_TARGET"

                        });


                        if (isViolation) {

                            metrics.unlocatedViolationNodes++;

                        } else {

                            metrics.unlocatedReviewNodes++;

                        }

                        continue;

                    }


                    // Identidad técnica del grupo.

                    const key = JSON.stringify([

                        scan.version,

                        scan.targetUrl,

                        scan.engine.version,

                        category,

                        rule.id,

                        node.target

                    ]);


                    if (!groups.has(key)) {

                        groups.set(key, {

                            id: createGroupId(key),

                            version: scan.version,

                            url: scan.targetUrl,

                            engineVersion: scan.engine.version,

                            category,

                            ruleId: rule.id,

                            description: rule.description ?? null,

                            help: rule.help ?? null,

                            helpUrl: rule.helpUrl ?? null,

                            wcagCriterionTags: (
                                rule.tags ?? []
                            ).filter(
                                tag => /^wcag\d{3,}$/.test(tag)
                            ),

                            target: node.target,

                            classification: "CANDIDATE",

                            observations: []

                        });

                    }


                    groups.get(key)
                        .observations
                        .push(observation);

                }

            }

        }

    }


    // Construye la representación final de los grupos.

    const findings = Array.from(

        groups.values(),

        group => ({

            ...group,

            occurrenceCount:
                group.observations.length,

            scenarios: [

                ...new Set(

                    group.observations.map(
                        item => item.scenarioId
                    )

                )

            ],

            devices: [

                ...new Set(

                    group.observations.map(
                        item => item.device
                    )

                )

            ],

            observedImpacts: [

                ...new Set(

                    group.observations.map(
                        item => item.impact
                    )

                )

            ]

        })

    );


    // Calcula las cantidades después de agrupar.

    for (const finding of findings) {

        const metrics = versions.get(
            finding.version
        );


        if (finding.category === "violations") {

            metrics.groupedViolations++;

        } else {

            metrics.groupedReviews++;

        }

    }


    return {

        type: "CONSOLIDATED_ACCESSIBILITY_FINDINGS",

        status: errors.length > 0
            ? "PARTIAL"
            : scans.length === 0
                ? "NO_DATA"
                : "CONSOLIDATED",

        processedOperations: scans.length,

        summary: Array.from(versions.values()),

        findings,

        unlocatedFindings,

        errors,

        limitations: [

            "Los grupos representan coincidencias técnicas, no defectos confirmados.",

            "Los selectores pueden cambiar entre estados de una aplicación.",

            "Un grupo puede contener observaciones de múltiples resoluciones.",

            "Los hallazgos inconclusos no se consideran infracciones confirmadas.",

            "Los errores técnicos no equivalen a ausencia de infracciones."

        ]

    };

}
