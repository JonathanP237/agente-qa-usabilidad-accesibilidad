
const VALID_STATUSES = [
    "PASSED",
    "FAILED",
    "BLOCKED",
    "ERROR"
];


function round(value) {

    return Number(value.toFixed(2));

}


// Calcula un porcentaje sin inventar un resultado
// cuando el denominador es cero o desconocido.

export function percentage(numerator, denominator) {

    if (denominator === null || denominator === 0) {

        return null;

    }

    return round(
        numerator / denominator * 100
    );

}


// Calcula las estadísticas de duración.

export function durationStatistics(values) {

    if (
        !Array.isArray(values) ||
        !values.every(
            value => Number.isFinite(value) && value >= 0
        )
    ) {

        throw new Error("Duraciones inválidas");

    }


    if (values.length === 0) {

        return {

            sampleSize: 0,

            meanMs: null,

            medianMs: null,

            minMs: null,

            maxMs: null

        };

    }


    const sorted = [...values].sort(
        (a, b) => a - b
    );


    const total = sorted.reduce(
        (sum, value) => sum + value,
        0
    );


    const middle = Math.floor(sorted.length / 2);


    const median = sorted.length % 2 === 0

        ? (sorted[middle - 1] + sorted[middle]) / 2

        : sorted[middle];


    return {

        sampleSize: sorted.length,

        meanMs: round(total / sorted.length),

        medianMs: round(median),

        minMs: round(sorted[0]),

        maxMs: round(sorted[sorted.length - 1])

    };

}


// Valida un resultado individual del Task Runner.

function validateExecution(execution) {

    for (const field of [

        "invocationId",

        "version",

        "device",

        "taskId"

    ]) {

        if (
            typeof execution?.[field] !== "string" ||
            !execution[field].trim()
        ) {

            throw new Error(
                `Identificador inválido: ${field}`
            );

        }

    }


    if (execution.measurementMode !== "AUTOMATED") {

        throw new Error(
            "Solo se admiten mediciones automatizadas"
        );

    }


    if (!VALID_STATUSES.includes(execution.status)) {

        throw new Error("Estado de tarea inválido");

    }


    const metrics = execution.metrics;


    if (!metrics) {

        throw new Error("Métricas no disponibles");

    }


    const {
        plannedActions,
        attemptedActions,
        completedActions,
        goalAchieved,
        satisfaction
    } = metrics;


    if (

        !Number.isInteger(plannedActions) ||

        !Number.isInteger(attemptedActions) ||

        !Number.isInteger(completedActions) ||

        plannedActions < 1 ||

        attemptedActions < 0 ||

        completedActions < 0 ||

        completedActions > attemptedActions ||

        attemptedActions > plannedActions

    ) {

        throw new Error(
            "Conteo de operaciones inconsistente"
        );

    }


    if (![true, false, null].includes(goalAchieved)) {

        throw new Error(
            "Resultado del objetivo inválido"
        );

    }


    if (satisfaction !== null) {

        throw new Error(
            "Una ejecución automatizada no mide satisfacción humana"
        );

    }


    const duration = execution.durationMs;


    if (
        duration !== null &&
        (!Number.isFinite(duration) || duration < 0)
    ) {

        throw new Error("Duración inválida");

    }


    // Una tarea aprobada debe tener su objetivo
    // verificado y todas sus operaciones completadas.

    if (

        execution.status === "PASSED" && (

            goalAchieved !== true ||

            completedActions !== plannedActions ||

            duration === null

        )

    ) {

        throw new Error(
            "Tarea aprobada con resultados inconsistentes"
        );

    }


    if (
        execution.status !== "PASSED" &&
        goalAchieved === true
    ) {

        throw new Error(
            "Objetivo alcanzado con estado incompatible"
        );

    }


    // Una tarea fallida pudo detenerse en una
    // comprobación intermedia, sin evaluar el objetivo.

    if (
        execution.status === "FAILED" &&
        (
            attemptedActions === 0 ||
            duration === null
        )
    ) {

        throw new Error(
            "Tarea fallida con ejecución inconsistente"
        );

    }


    // Una tarea bloqueada no debe haber interactuado.

    if (

        execution.status === "BLOCKED" && (

            attemptedActions !== 0 ||

            completedActions !== 0 ||

            goalAchieved !== null ||

            duration !== null

        )

    ) {

        throw new Error(
            "Tarea bloqueada con resultados inconsistentes"
        );

    }


    if (
        execution.status === "ERROR" &&
        goalAchieved !== null
    ) {

        throw new Error(
            "Error técnico con objetivo indebidamente evaluado"
        );

    }

}


// Consolida los indicadores de un conjunto de tareas.

function summarizeTasks(executions, plannedTasks = null) {

    const statuses = {

        PASSED: 0,

        FAILED: 0,

        BLOCKED: 0,

        ERROR: 0

    };


    let plannedActions = 0;

    let attemptedActions = 0;

    let completedActions = 0;

    let tasksWithActionsAttempted = 0;

    let goalsAchieved = 0;

    let goalsNotAchieved = 0;

    let goalsNotEvaluated = 0;


    const successfulDurations = [];


    for (const execution of executions) {

        statuses[execution.status]++;


        const metrics = execution.metrics;


        plannedActions += metrics.plannedActions;

        attemptedActions += metrics.attemptedActions;

        completedActions += metrics.completedActions;


        if (metrics.attemptedActions > 0) {

            tasksWithActionsAttempted++;

        }


        if (metrics.goalAchieved === true) {

            goalsAchieved++;

        } else if (metrics.goalAchieved === false) {

            goalsNotAchieved++;

        } else {

            goalsNotEvaluated++;

        }


        // Solo compara tiempos de tareas aprobadas.

        if (execution.status === "PASSED") {

            successfulDurations.push(
                execution.durationMs
            );

        }

    }


    const processedTasks = executions.length;


    return {

        coverage: {

            plannedTasks,

            processedTasks,

            tasksWithActionsAttempted,

            notProcessedTasks:

                plannedTasks === null

                    ? null

                    : plannedTasks - processedTasks,


            processingCoverageRate: percentage(

                processedTasks,

                plannedTasks

            ),


            attemptedTaskRate: percentage(

                tasksWithActionsAttempted,

                plannedTasks

            )

        },


        effectiveness: {

            passed: statuses.PASSED,

            failed: statuses.FAILED,

            blocked: statuses.BLOCKED,

            errors: statuses.ERROR,


            passRatePlanned: percentage(

                statuses.PASSED,

                plannedTasks

            ),


            passRateWithVerdict: percentage(

                statuses.PASSED,

                statuses.PASSED + statuses.FAILED

            ),


            goalsAchieved,

            goalsNotAchieved,

            goalsNotEvaluated,


            observedGoalAchievementRate: percentage(

                goalsAchieved,

                goalsAchieved + goalsNotAchieved

            )

        },


        efficiency: {

            plannedActions,

            attemptedActions,

            completedActions,


            notAttemptedActions:
                plannedActions - attemptedActions,


            incompleteAttemptedActions:
                attemptedActions - completedActions,


            actionCompletionRate: percentage(

                completedActions,

                attemptedActions

            ),


            successfulTaskDurations:

                durationStatistics(
                    successfulDurations
                )

        },


        satisfaction: {

            status: "NOT_EVALUATED",

            humanParticipants: 0,

            score: null,

            reason:
                "No participaron usuarios humanos"

        }

    };

}


// Agrupa los resultados según los campos solicitados.

function groupExecutions(executions, fields) {

    const groups = new Map();


    for (const execution of executions) {

        const identity = Object.fromEntries(

            fields.map(field => [

                field,

                execution[field]

            ])

        );


        const key = JSON.stringify(identity);


        if (!groups.has(key)) {

            groups.set(key, {

                identity,

                executions: []

            });

        }


        groups.get(key).executions.push(execution);

    }


    return Array.from(groups.values(), group => ({

        ...group.identity,

        metrics: summarizeTasks(
            group.executions
        )

    }));

}


// Función principal del componente.

export function calculateUsabilityMetrics(
    executions,
    plannedTasks
) {

    if (!Array.isArray(executions)) {

        throw new Error(
            "Se esperaba un arreglo de ejecuciones"
        );

    }


    if (
        !Number.isInteger(plannedTasks) ||
        plannedTasks < executions.length
    ) {

        throw new Error(
            "Cantidad de tareas planificadas inconsistente"
        );

    }


    const identities = new Set();

    const invocationIds = new Set();


    for (const execution of executions) {

        validateExecution(execution);


        invocationIds.add(execution.invocationId);


        const key = JSON.stringify([

            execution.invocationId,

            execution.version,

            execution.device,

            execution.taskId

        ]);


        if (identities.has(key)) {

            throw new Error(
                "Ejecución de tarea duplicada"
            );

        }


        identities.add(key);

    }


    if (invocationIds.size > 1) {

        throw new Error(
            "No se deben mezclar corridas independientes"
        );

    }


    const overall = summarizeTasks(
        executions,
        plannedTasks
    );


    return {

        type: "USABILITY_METRICS",

        measurementMode: "AUTOMATED",

        status: executions.length === 0

            ? "NO_DATA"

            : executions.length < plannedTasks

                ? "PARTIAL"

                : "CALCULATED",


        sourceInvocationId:

            executions[0]?.invocationId ?? null,


        overall,


        byVersion: groupExecutions(

            executions,

            ["version"]

        ),


        byVersionAndTask: groupExecutions(

            executions,

            ["version", "taskId"]

        ),


        byCombination: groupExecutions(

            executions,

            ["version", "device", "taskId"]

        ),


        limitations: [

            "Los indicadores corresponden a tareas automatizadas.",

            "Las duraciones no representan tiempos de usuarios humanos.",

            "Las estadísticas de duración solo incluyen tareas aprobadas.",

            "Las operaciones representan llamadas programadas a Playwright.",

            "La planificación por grupo no se conoce de manera independiente.",

            "No se evaluó la satisfacción de usuarios.",

            "Una sola observación por combinación no permite conclusiones estadísticas sólidas.",

            "Los valores null representan información no disponible o no evaluable."

        ]

    };

}
