
import { test } from "node:test";
import assert from "node:assert/strict";

import {
    HEURISTICS
} from "../../core/usability/heuristic-catalog.js";

import {

    prepareHeuristicReview,

    validateHeuristicReview

} from "../../core/usability/heuristic-review.js";


// Datos sintéticos para verificar el componente.

function createRow(overrides = {}) {

    const row = {

        version: "1.0.0",

        device: "desktop",

        scenario: "REC-001",

        status: "RECOVERED",

        rejectionVerified: true,

        recoveryVerified: true,

        recoveryActions: 2,

        generalMessage: "Error",

        fieldMessage: null,

        fieldMessageVisible: false,

        ariaInvalid: null,

        errorAssociated: false,

        validDataPreserved: true,

        cartPreserved: true,

        observationError: null,

        ...overrides

    };


    return {

        ...row,

        report:
            `${row.version}-${row.device}-${row.scenario}.json`

    };

}


function createManifest(rows = [createRow()]) {

    return {

        type: "ERROR_RECOVERY_SUMMARY",

        measurementMode: "AUTOMATED",

        invocationId: "fixture-run",

        summary: rows

    };

}


// Construye una respuesta sintética válida.

function createReview(packet) {

    return {

        sourceInvocationId:
            packet.sourceInvocationId,

        evaluations: packet.evaluations.map(item => ({

            id: item.id,

            status: item.evidenceIds.length > 0

                ? "NO_ISSUE_OBSERVED"

                : "INSUFFICIENT_EVIDENCE",

            evidenceIds: item.evidenceIds.slice(0, 1),

            rationale:
                "Justificación sintética de prueba.",

            recommendation: null

        }))

    };

}


// UT-01

test("Contiene diez heurísticas con identificadores únicos", () => {

    assert.equal(HEURISTICS.length, 10);

    assert.equal(

        new Set(
            HEURISTICS.map(item => item.id)
        ).size,

        10

    );

});


// UT-02

test("Prepara evaluaciones sin mezclar evidencias de versiones diferentes", () => {

    const packet = prepareHeuristicReview(

        createManifest([

            createRow(),

            createRow({
                version: "1.0.1"
            })

        ])

    );


    assert.equal(packet.status, "PREPARED");

    assert.equal(packet.evidence.length, 2);

    assert.equal(packet.evaluations.length, 20);


    const first = packet.evaluations.find(

        item => item.id === "1.0.0:H09"

    );


    assert.deepEqual(

        first.evidenceIds,

        ["REC:1.0.0:desktop:REC-001"]

    );


    assert.equal(

        packet.evaluations.filter(
            item => item.evidenceIds.length > 0
        ).length,

        6

    );


    assert.ok(

        packet.evaluations.every(
            item => item.status === "PENDING_REVIEW"
        )

    );

});


// UT-03

test("Conserva observaciones negativas y valores desconocidos", () => {

    const packet = prepareHeuristicReview(

        createManifest()

    );


    const observations =
        packet.evidence[0].observations;


    assert.equal(

        observations.fieldMessageVisible,

        false

    );


    assert.equal(

        observations.fieldMessage,

        null

    );


    assert.equal(

        observations.ariaInvalid,

        null

    );

});


// UT-04

test("Rechaza evidencias duplicadas y estados incompatibles", () => {

    assert.throws(

        () => prepareHeuristicReview(

            createManifest([
                createRow(),
                createRow()
            ])

        ),

        /Evidencia duplicada/

    );


    assert.throws(

        () => prepareHeuristicReview(

            createManifest([

                createRow({
                    recoveryVerified: false
                })

            ])

        ),

        /Recuperación con resultados inconsistentes/

    );

});


// UT-05

test("No utiliza errores técnicos como evidencia de calidad", () => {

    const packet = prepareHeuristicReview(

        createManifest([

            createRow({

                status: "ERROR",

                rejectionVerified: null,

                recoveryVerified: null

            })

        ])

    );


    assert.equal(packet.evidence.length, 1);

    assert.equal(packet.evaluations.length, 10);


    assert.ok(

        packet.evaluations.every(

            item => item.evidenceIds.length === 0

        )

    );

});


// UT-06

test("Valida una respuesta estructurada sin confirmar su interpretación", () => {

    const packet = prepareHeuristicReview(

        createManifest()

    );


    const review = createReview(packet);


    const evaluation = review.evaluations.find(

        item => item.id === "1.0.0:H09"

    );


    evaluation.status = "POTENTIAL_ISSUE";

    evaluation.recommendation =
        "Revisar la claridad del mensaje.";


    const result = validateHeuristicReview(

        packet,

        review

    );


    assert.equal(

        result.status,

        "VALIDATED_STRUCTURE"

    );


    assert.equal(result.evaluated, 10);

    assert.equal(result.potentialIssues, 1);

    assert.equal(result.noIssuesObserved, 2);

    assert.equal(result.insufficientEvidence, 7);

    assert.equal(result.humanReviewRequired, true);

    assert.equal(result.semanticAccuracyVerified, false);

});


// UT-07

test("Rechaza referencias inventadas o de otro alcance", () => {

    const packet = prepareHeuristicReview(

        createManifest()

    );


    const review = createReview(packet);


    const evaluation = review.evaluations.find(

        item => item.id === "1.0.0:H09"

    );


    evaluation.evidenceIds = ["EVIDENCIA-INEXISTENTE"];


    assert.throws(

        () => validateHeuristicReview(packet, review),

        /Referencia de evidencia no autorizada/

    );


    const second = createReview(packet);


    const help = second.evaluations.find(

        item => item.id === "1.0.0:H10"

    );


    help.evidenceIds = [

        "REC:1.0.0:desktop:REC-001"

    ];


    assert.throws(

        () => validateHeuristicReview(packet, second),

        /Referencia de evidencia no autorizada/

    );

});


// UT-08

test("Rechaza conclusiones sin evidencia y defectos confirmados automáticamente", () => {

    const packet = prepareHeuristicReview(

        createManifest()

    );


    const review = createReview(packet);


    const evaluation = review.evaluations.find(

        item => item.id === "1.0.0:H10"

    );


    evaluation.status = "NO_ISSUE_OBSERVED";


    assert.throws(

        () => validateHeuristicReview(packet, review),

        /No se admite una valoración sin evidencia/

    );


    const second = createReview(packet);


    second.evaluations[0].status =
        "CONFIRMED_DEFECT";


    assert.throws(

        () => validateHeuristicReview(packet, second),

        /Estado heurístico no permitido/

    );


    const third = createReview(packet);

    third.evaluations.pop();


    assert.throws(

        () => validateHeuristicReview(packet, third),

        /Cantidad de evaluaciones incorrecta/

    );

});
