
import { test } from "node:test";

import assert from "node:assert/strict";

import {

    percentage,

    durationStatistics,

    calculateUsabilityMetrics

} from "../../core/usability/usability-metrics.js";


// Construye un resultado sintético reutilizable.

function createExecution(overrides = {}) {

    const {
        metrics = {},
        ...properties
    } = overrides;


    return {

        invocationId: "fixture-run",

        version: "1.0.0",

        device: "desktop",

        taskId: "USA-001",

        measurementMode: "AUTOMATED",

        status: "PASSED",

        durationMs: 100,


        ...properties,


        metrics: {

            plannedActions: 2,

            attemptedActions: 2,

            completedActions: 2,

            goalAchieved: true,

            satisfaction: null,

            ...metrics

        }

    };

}


// 1. Cálculo de porcentajes.

test("Calcula porcentajes sin realizar divisiones entre cero", () => {

    assert.equal(percentage(8, 10), 80);

    assert.equal(percentage(1, 3), 33.33);

    assert.equal(percentage(0, 10), 0);

    assert.equal(percentage(0, 0), null);

    assert.equal(percentage(5, null), null);

});


// 2. Cálculo de estadísticas.

test("Calcula correctamente media, mediana, mínimo y máximo", () => {

    assert.deepEqual(

        durationStatistics([
            1000, 120, 130, 150, 100
        ]),

        {

            sampleSize: 5,

            meanMs: 300,

            medianMs: 130,

            minMs: 100,

            maxMs: 1000

        }

    );


    assert.equal(

        durationStatistics([
            100, 120, 140, 160
        ]).medianMs,

        130

    );


    assert.throws(

        () => durationStatistics([100, -5]),

        /Duraciones inválidas/

    );

});


// 3. Ausencia de resultados.

test("Conserva valores desconocidos cuando no existen ejecuciones", () => {

    const result = calculateUsabilityMetrics(
        [],
        0
    );


    assert.equal(result.status, "NO_DATA");

    assert.equal(

        result.overall.coverage.processingCoverageRate,

        null

    );


    assert.equal(

        result.overall.effectiveness.passRateWithVerdict,

        null

    );


    assert.deepEqual(

        result.overall.efficiency.successfulTaskDurations,

        {

            sampleSize: 0,

            meanMs: null,

            medianMs: null,

            minMs: null,

            maxMs: null

        }

    );


    assert.equal(

        result.overall.satisfaction.score,

        null

    );


    assert.equal(

        result.overall.satisfaction.status,

        "NOT_EVALUATED"

    );

});


// 4. Procesamiento de diferentes resultados.

test("Diferencia tareas aprobadas, fallidas, bloqueadas, errores y pendientes", () => {

    const executions = [

        // Tarea aprobada.

        createExecution({

            taskId: "USA-001",

            durationMs: 100

        }),


        // Segunda tarea aprobada.

        createExecution({

            taskId: "USA-002",

            durationMs: 300

        }),


        // Objetivo final no alcanzado.

        createExecution({

            taskId: "USA-003",

            status: "FAILED",

            durationMs: 500,

            metrics: {

                goalAchieved: false

            }

        }),


        // Comprobación intermedia fallida.

        createExecution({

            taskId: "USA-004",

            status: "FAILED",

            durationMs: 50,

            metrics: {

                attemptedActions: 1,

                completedActions: 1,

                goalAchieved: null

            }

        }),


        // Tarea bloqueada.

        createExecution({

            taskId: "USA-005",

            status: "BLOCKED",

            durationMs: null,

            metrics: {

                attemptedActions: 0,

                completedActions: 0,

                goalAchieved: null

            }

        }),


        // Error técnico.

        createExecution({

            taskId: "USA-006",

            status: "ERROR",

            durationMs: 20,

            metrics: {

                attemptedActions: 1,

                completedActions: 0,

                goalAchieved: null

            }

        })

    ];


    // Se planificaron siete tareas,
    // pero solamente existen seis resultados.

    const result = calculateUsabilityMetrics(
        executions,
        7
    );


    assert.equal(result.status, "PARTIAL");


    const {

        coverage,

        effectiveness,

        efficiency

    } = result.overall;


    assert.equal(coverage.plannedTasks, 7);

    assert.equal(coverage.processedTasks, 6);

    assert.equal(coverage.notProcessedTasks, 1);

    assert.equal(coverage.tasksWithActionsAttempted, 5);

    assert.equal(coverage.processingCoverageRate, 85.71);


    assert.equal(effectiveness.passed, 2);

    assert.equal(effectiveness.failed, 2);

    assert.equal(effectiveness.blocked, 1);

    assert.equal(effectiveness.errors, 1);


    assert.equal(effectiveness.passRatePlanned, 28.57);

    assert.equal(effectiveness.passRateWithVerdict, 50);


    assert.equal(effectiveness.goalsAchieved, 2);

    assert.equal(effectiveness.goalsNotAchieved, 1);

    assert.equal(effectiveness.goalsNotEvaluated, 3);

    assert.equal(

        effectiveness.observedGoalAchievementRate,

        66.67

    );


    assert.equal(efficiency.plannedActions, 12);

    assert.equal(efficiency.attemptedActions, 8);

    assert.equal(efficiency.completedActions, 7);

    assert.equal(efficiency.notAttemptedActions, 4);

    assert.equal(efficiency.incompleteAttemptedActions, 1);

    assert.equal(efficiency.actionCompletionRate, 87.5);


    // Solo se consideran las duraciones
    // de las dos tareas aprobadas.

    assert.deepEqual(

        efficiency.successfulTaskDurations,

        {

            sampleSize: 2,

            meanMs: 200,

            medianMs: 200,

            minMs: 100,

            maxMs: 300

        }

    );

});


// 5. Agrupación de resultados.

test("Agrupa resultados por versión, tarea y resolución", () => {

    const executions = [

        createExecution(),

        createExecution({

            device: "mobile",

            durationMs: 200

        }),

        createExecution({

            version: "1.0.1",

            durationMs: 150

        })

    ];


    const result = calculateUsabilityMetrics(
        executions,
        3
    );


    assert.equal(result.status, "CALCULATED");

    assert.equal(result.byVersion.length, 2);

    assert.equal(result.byVersionAndTask.length, 2);

    assert.equal(result.byCombination.length, 3);


    const firstVersion = result.byVersion.find(

        item => item.version === "1.0.0"

    );


    assert.equal(

        firstVersion.metrics.coverage.processedTasks,

        2

    );


    assert.equal(

        firstVersion.metrics.coverage.plannedTasks,

        null

    );


    assert.equal(

        firstVersion.metrics.efficiency
            .successfulTaskDurations.meanMs,

        150

    );

});


// 6. Prevención de doble contabilización.

test("Rechaza ejecuciones duplicadas y corridas independientes mezcladas", () => {

    assert.throws(

        () => calculateUsabilityMetrics([

            createExecution(),

            createExecution()

        ], 2),

        /Ejecución de tarea duplicada/

    );


    assert.throws(

        () => calculateUsabilityMetrics([

            createExecution(),

            createExecution({

                invocationId: "another-run",

                device: "mobile"

            })

        ], 2),

        /No se deben mezclar corridas independientes/

    );

});


// 7. Validación de estados.

test("Rechaza resultados incompatibles con el estado de la tarea", () => {

    assert.throws(

        () => calculateUsabilityMetrics([

            createExecution({

                metrics: {

                    goalAchieved: false

                }

            })

        ], 1),

        /Tarea aprobada con resultados inconsistentes/

    );


    assert.throws(

        () => calculateUsabilityMetrics([

            createExecution({

                status: "BLOCKED",

                durationMs: null,

                metrics: {

                    goalAchieved: null

                }

            })

        ], 1),

        /Tarea bloqueada con resultados inconsistentes/

    );


    assert.throws(

        () => calculateUsabilityMetrics([

            createExecution({

                status: "DESIGNED"

            })

        ], 1),

        /Estado de tarea inválido/

    );

});


// 8. Validación de métricas y modalidad.

test("Rechaza conteos inválidos y satisfacción humana inventada", () => {

    assert.throws(

        () => calculateUsabilityMetrics([

            createExecution({

                metrics: {

                    attemptedActions: 3

                }

            })

        ], 1),

        /Conteo de operaciones inconsistente/

    );


    assert.throws(

        () => calculateUsabilityMetrics([

            createExecution({

                metrics: {

                    satisfaction: 95

                }

            })

        ], 1),

        /Una ejecución automatizada no mide satisfacción humana/

    );


    assert.throws(

        () => calculateUsabilityMetrics([

            createExecution({

                measurementMode: "HUMAN"

            })

        ], 1),

        /Solo se admiten mediciones automatizadas/

    );


    assert.throws(

        () => calculateUsabilityMetrics([

            createExecution()

        ], 0),

        /Cantidad de tareas planificadas inconsistente/

    );

});
