
import {
    HEURISTICS,
    HEURISTIC_SOURCE
} from "./heuristic-catalog.js";


// Alcance de la primera evaluación.

const RECOVERY_SCOPE = {

    H01: "Retroalimentación durante el rechazo y la recuperación.",

    H05: "Rechazo de datos inválidos. No evalúa toda la prevención previa al envío.",

    H09: "Mensajes de error, conservación de datos y recuperación."

};


const REVIEW_STATUSES = [

    "POTENTIAL_ISSUE",

    "NO_ISSUE_OBSERVED",

    "INSUFFICIENT_EVIDENCE"

];


const RECOVERY_STATUSES = [

    "RECOVERED",

    "REJECTION_NOT_VERIFIED",

    "RECOVERY_NOT_VERIFIED",

    "BLOCKED",

    "ERROR"

];


function validText(value) {

    return typeof value === "string" &&
        value.trim().length > 0;

}


// PREPARAR EVIDENCIAS

export function prepareHeuristicReview(manifest) {

    if (

        manifest?.type !== "ERROR_RECOVERY_SUMMARY" ||

        manifest.measurementMode !== "AUTOMATED" ||

        !validText(manifest.invocationId) ||

        !Array.isArray(manifest.summary)

    ) {

        throw new Error(
            "Resumen de recuperación inválido"
        );

    }


    const evidence = [];

    const identities = new Set();

    const versions = new Set();


    for (const row of manifest.summary) {

        if (

            ![row.version, row.device, row.scenario]
                .every(value =>
                    validText(value) &&
                    /^[a-zA-Z0-9._-]+$/.test(value)
                ) ||

            !RECOVERY_STATUSES.includes(row.status)

        ) {

            throw new Error(
                "Registro de recuperación inválido"
            );

        }


        const expectedReport =
            `${row.version}-${row.device}-${row.scenario}.json`;


        if (row.report !== expectedReport) {

            throw new Error(
                "Referencia de informe inválida"
            );

        }


        if (

            row.status === "RECOVERED" &&

            (
                row.rejectionVerified !== true ||

                row.recoveryVerified !== true
            )

        ) {

            throw new Error(
                "Recuperación con resultados inconsistentes"
            );

        }


        const id =
            `REC:${row.version}:${row.device}:${row.scenario}`;


        if (identities.has(id)) {

            throw new Error(
                "Evidencia duplicada"
            );

        }


        identities.add(id);

        versions.add(row.version);


        evidence.push({

            id,

            sourceInvocationId: manifest.invocationId,

            sourceReport: row.report,

            version: row.version,

            device: row.device,

            scenario: row.scenario,

            measurementMode: "AUTOMATED",

            status: row.status,

            observations: {

                rejectionVerified:
                    row.rejectionVerified ?? null,

                recoveryVerified:
                    row.recoveryVerified ?? null,

                recoveryActions:
                    row.recoveryActions ?? null,

                generalMessage:
                    row.generalMessage ?? null,

                fieldMessage:
                    row.fieldMessage ?? null,

                fieldMessageVisible:
                    row.fieldMessageVisible ?? null,

                ariaInvalid:
                    row.ariaInvalid ?? null,

                errorAssociated:
                    row.errorAssociated ?? null,

                validDataPreserved:
                    row.validDataPreserved ?? null,

                cartPreserved:
                    row.cartPreserved ?? null,

                observationError:
                    row.observationError ?? null

            }

        });

    }


    const evaluations = [];


    for (const version of versions) {

        for (const heuristic of HEURISTICS) {

            const supported =
                Object.hasOwn(
                    RECOVERY_SCOPE,
                    heuristic.id
                );


            // No proporciona errores técnicos o tareas
            // bloqueadas como evidencia de calidad.

            const candidates = supported

                ? evidence.filter(item =>

                    item.version === version &&

                    item.status !== "ERROR" &&

                    item.status !== "BLOCKED"

                )

                : [];


            evaluations.push({

                id: `${version}:${heuristic.id}`,

                version,

                heuristicId: heuristic.id,

                heuristicName: heuristic.name,

                questions: heuristic.questions,

                scope: supported

                    ? RECOVERY_SCOPE[heuristic.id]

                    : "Fuera del alcance de esta evaluación.",

                evidenceIds:
                    candidates.map(item => item.id),

                status: "PENDING_REVIEW"

            });

        }

    }


    return {

        type: "HEURISTIC_REVIEW_PACKET",

        sourceInvocationId: manifest.invocationId,

        status: evidence.length === 0
            ? "NO_DATA"
            : "PREPARED",

        source: HEURISTIC_SOURCE,

        evidence,

        evaluations,

        limitations: [

            "La evaluación utiliza resultados automatizados de recuperación.",

            "Solo se aporta evidencia inicial para H01, H05 y H09.",

            "Los textos y observaciones no representan opiniones de usuarios.",

            "Las evaluaciones de IA requieren revisión humana.",

            "Las referencias son trazables, pero no certifican la validez semántica de una conclusión."

        ]

    };

}


// VALIDAR LA RESPUESTA PROPUESTA POR LA IA

export function validateHeuristicReview(packet, review) {

    if (

        packet?.type !== "HEURISTIC_REVIEW_PACKET" ||

        !Array.isArray(packet.evaluations) ||

        !Array.isArray(packet.evidence) ||

        review?.sourceInvocationId !== packet.sourceInvocationId ||

        !Array.isArray(review.evaluations)

    ) {

        throw new Error(
            "Respuesta heurística inválida"
        );

    }


    const expected = new Map(

        packet.evaluations.map(item => [

            item.id,

            item

        ])

    );


    const knownEvidence = new Set(

        packet.evidence.map(item => item.id)

    );


    const reviewed = new Set();


    if (review.evaluations.length !== expected.size) {

        throw new Error(
            "Cantidad de evaluaciones incorrecta"
        );

    }


    for (const item of review.evaluations) {

        const original = expected.get(item.id);


        if (!original || reviewed.has(item.id)) {

            throw new Error(
                "Evaluación desconocida o duplicada"
            );

        }


        reviewed.add(item.id);


        if (!REVIEW_STATUSES.includes(item.status)) {

            throw new Error(
                "Estado heurístico no permitido"
            );

        }


        if (

            !validText(item.rationale) ||

            !Array.isArray(item.evidenceIds)

        ) {

            throw new Error(
                "Justificación o evidencias inválidas"
            );

        }


        const allowed = new Set(original.evidenceIds);


        for (const id of item.evidenceIds) {

            if (
                !allowed.has(id) ||
                !knownEvidence.has(id)
            ) {

                throw new Error(
                    "Referencia de evidencia no autorizada"
                );

            }

        }


        if (

            item.status !== "INSUFFICIENT_EVIDENCE" &&

            item.evidenceIds.length === 0

        ) {

            throw new Error(
                "No se admite una valoración sin evidencia"
            );

        }


        if (

            item.status === "POTENTIAL_ISSUE" &&

            !validText(item.recommendation)

        ) {

            throw new Error(
                "El hallazgo requiere una recomendación"
            );

        }

    }


    return {

        type: "HEURISTIC_REVIEW_VALIDATION",

        status: "VALIDATED_STRUCTURE",

        sourceInvocationId: packet.sourceInvocationId,

        evaluated: review.evaluations.length,

        potentialIssues: review.evaluations.filter(

            item => item.status === "POTENTIAL_ISSUE"

        ).length,

        noIssuesObserved: review.evaluations.filter(

            item => item.status === "NO_ISSUE_OBSERVED"

        ).length,

        insufficientEvidence: review.evaluations.filter(

            item => item.status === "INSUFFICIENT_EVIDENCE"

        ).length,

        humanReviewRequired: true,

        semanticAccuracyVerified: false,

        limitations: [

            "La validación comprueba estructura y referencias.",

            "No verifica automáticamente si la interpretación de la IA es correcta.",

            "No confirma defectos ni cumplimiento integral de las heurísticas."

        ]

    };

}
