
import { runUsabilityTask } from "./task-runner.js";


// Ejecuta un escenario de rechazo y recuperación.

export async function runErrorRecovery(
    page,
    scenario,
    { capture = null } = {}
) {

    if (
        typeof scenario?.id !== "string" ||
        !scenario.id.trim() ||
        !scenario.rejectionTask ||
        !scenario.recoveryTask ||
        typeof scenario.inspectRejection !== "function"
    ) {

        throw new Error(
            "Definición de recuperación inválida"
        );

    }

    if (capture !== null && typeof capture !== "function") {

        throw new Error(
            "Función de captura inválida"
        );

    }


    const result = {

        type: "ERROR_RECOVERY_EXECUTION",

        scenarioId: scenario.id,

        description: scenario.description ?? null,

        measurementMode: "AUTOMATED",

        status: null,

        startedAt: new Date().toISOString(),

        finishedAt: null,

        rejection: null,

        recovery: null,

        observations: null,

        observationError: null,

        evidence: [],

        metrics: {

            rejectionVerified: null,

            recoveryVerified: null,

            rejectionActions: null,

            recoveryActions: null,

            recoveryDurationMs: null,

            satisfaction: null

        },

        limitations: [

            "La corrección es conocida previamente por el ejecutor.",

            "La recuperación técnica no demuestra que un usuario comprenda el mensaje.",

            "Los tiempos y acciones corresponden a automatización.",

            "No se evaluó la satisfacción humana.",

            "Las propiedades ARIA son indicadores técnicos y no certifican conformidad."

        ]

    };


    // Captura evidencias sin alterar el resultado
    // de las comprobaciones ejecutadas.

    async function captureEvidence(phase) {

        if (!capture) {

            return;

        }

        try {

            const screenshot = await capture(
                page,
                phase
            );

            if (
                typeof screenshot !== "string" ||
                !screenshot.trim()
            ) {

                throw new Error(
                    "Referencia de captura inválida"
                );

            }

            result.evidence.push({

                phase,

                status: "CAPTURED",

                screenshot

            });

        } catch (error) {

            result.evidence.push({

                phase,

                status: "ERROR",

                screenshot: null,

                error: error.message

            });

        }

    }


    try {

        // ETAPA 1: provocar el error.

        result.rejection = await runUsabilityTask(

            page,

            scenario.rejectionTask

        );


        result.metrics.rejectionVerified =
            result.rejection.metrics.goalAchieved;


        result.metrics.rejectionActions =

            result.rejection.metrics.attemptedActions;


        await captureEvidence("AFTER_REJECTION");


        // No continúa si el rechazo no fue verificado.

        if (result.rejection.status !== "PASSED") {

            result.status =

                result.rejection.status === "ERROR"

                    ? "ERROR"

                    : result.rejection.status === "BLOCKED"

                        ? "BLOCKED"

                        : "REJECTION_NOT_VERIFIED";

            return result;

        }


        // ETAPA 2: observar la respuesta del producto.

        try {

            result.observations =
                await scenario.inspectRejection(page);

        } catch (error) {

            result.observationError = error.message;

        }


        // ETAPA 3: intentar corregir el error.

        result.recovery = await runUsabilityTask(

            page,

            scenario.recoveryTask

        );


        result.metrics.recoveryVerified =
            result.recovery.metrics.goalAchieved;


        result.metrics.recoveryActions =
            result.recovery.metrics.attemptedActions;


        result.metrics.recoveryDurationMs =
            result.recovery.durationMs;


        await captureEvidence("AFTER_RECOVERY");


        if (result.recovery.status === "PASSED") {

            result.status = "RECOVERED";

        } else if (result.recovery.status === "ERROR") {

            result.status = "ERROR";

        } else if (result.recovery.status === "BLOCKED") {

            result.status = "BLOCKED";

        } else {

            result.status = "RECOVERY_NOT_VERIFIED";

        }


    } catch (error) {

        result.status = "ERROR";

        result.error = error.message;


    } finally {

        result.finishedAt = new Date().toISOString();

    }


    return result;

}
