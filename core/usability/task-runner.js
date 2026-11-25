
import { performance } from "node:perf_hooks";
import { isDeepStrictEqual } from "node:util";


// Operaciones de interacción soportadas.

const SUPPORTED_ACTIONS = [
    "click",
    "fill"
];


// Valida una comprobación antes de ejecutar la tarea.

function validateCheck(check) {

    if (
        !check ||
        typeof check.observe !== "function" ||
        !Object.hasOwn(check, "expected") ||
        check.expected === undefined
    ) {

        throw new Error(
            "Comprobación de resultado inválida"
        );

    }

}


// Valida la definición de la tarea.

function validateTask(task) {

    if (
        typeof task?.id !== "string" ||
        !task.id.trim() ||
        typeof task.goal !== "string" ||
        !task.goal.trim()
    ) {

        throw new Error(
            "Identificador u objetivo de tarea inválido"
        );

    }


    if (
        !Array.isArray(task.steps) ||
        task.steps.length === 0
    ) {

        throw new Error(
            "La tarea debe contener operaciones"
        );

    }


    validateCheck(task.precondition);

    validateCheck(task.finalCheck);


    for (const step of task.steps) {

        if (
            !step ||
            !SUPPORTED_ACTIONS.includes(step.action)
        ) {

            throw new Error(
                "Operación de interacción no soportada"
            );

        }


        if (
            typeof step.selector !== "string" ||
            !step.selector.trim() ||
            typeof step.description !== "string" ||
            !step.description.trim()
        ) {

            throw new Error(
                "Selector o descripción inválidos"
            );

        }


        if (
            step.action === "fill" &&
            typeof step.value !== "string"
        ) {

            throw new Error(
                "La operación fill requiere un texto"
            );

        }


        if (step.check !== undefined) {

            validateCheck(step.check);

        }

    }

}


// Compara el resultado observado con el esperado.

async function evaluateCheck(page, check) {

    const actual = await check.observe(page);


    if (actual === undefined) {

        throw new Error(
            "No se obtuvo un resultado observable"
        );

    }


    return {

        expected: check.expected,

        actual,

        passed: isDeepStrictEqual(
            actual,
            check.expected
        )

    };

}


// Ejecuta una interacción real.

async function performAction(page, step) {

    const locator = page.locator(
        step.selector
    );


    switch (step.action) {

        case "click":

            await locator.click();

            break;


        case "fill":

            await locator.fill(step.value);

            break;


        default:

            throw new Error(
                "Operación no soportada"
            );

    }

}


// Ejecuta una tarea completa.

export async function runUsabilityTask(page, task) {

    validateTask(task);


    const startedAt = new Date().toISOString();

    let taskStart = null;


    const result = {

        type: "USABILITY_TASK_EXECUTION",

        taskId: task.id,

        goal: task.goal,

        measurementMode: "AUTOMATED",

        status: null,

        stage: "PRECONDITION",

        startedAt,

        finishedAt: null,

        durationMs: null,

        precondition: null,

        finalCheck: null,

        error: null,

        steps: [],

        metrics: {

            plannedActions: task.steps.length,

            attemptedActions: 0,

            completedActions: 0,

            goalAchieved: null,

            satisfaction: null

        },

        limitations: [

            "Los tiempos corresponden a automatización, no a usuarios humanos.",

            "Cada operación click o fill cuenta como una acción programada.",

            "No se cuentan pulsaciones individuales ni movimientos del ratón.",

            "La ejecución conoce previamente los selectores de la interfaz.",

            "La satisfacción del usuario no fue evaluada."

        ]

    };


    try {

        // Verifica las condiciones iniciales.

        result.precondition = await evaluateCheck(
            page,
            task.precondition
        );


        if (!result.precondition.passed) {

            result.status = "BLOCKED";

            return result;

        }


        // El tiempo comienza después de comprobar
        // las precondiciones.

        taskStart = performance.now();


        for (
            const [index, step] of task.steps.entries()
        ) {

            result.stage = "ACTION";


            const stepStart = performance.now();


            const record = {

                step: index + 1,

                description: step.description,

                action: step.action,

                selector: step.selector,

                status: null,

                actionCompleted: false,

                check: null,

                durationMs: null,

                error: null

            };


            result.steps.push(record);

            result.metrics.attemptedActions++;


            try {

                await performAction(page, step);

                record.actionCompleted = true;

                result.metrics.completedActions++;


                // Verificación opcional del paso.

                if (step.check) {

                    result.stage = "STEP_CHECK";

                    record.check = await evaluateCheck(
                        page,
                        step.check
                    );


                    if (!record.check.passed) {

                        record.status = "FAILED";

                        result.status = "FAILED";

                        // El flujo fue interrumpido.
                        // El objetivo final no fue verificado.

                        return result;

                    }

                }


                record.status = step.check
                    ? "PASSED"
                    : "ACTION_COMPLETED";


            } catch (error) {

                record.status = "ERROR";

                record.error = error.message;

                throw error;


            } finally {

                record.durationMs =
                    performance.now() - stepStart;

            }

        }


        // Verifica el objetivo final de la tarea.

        result.stage = "FINAL_CHECK";


        result.finalCheck = await evaluateCheck(
            page,
            task.finalCheck
        );


        result.metrics.goalAchieved =
            result.finalCheck.passed;


        result.status = result.finalCheck.passed
            ? "PASSED"
            : "FAILED";


        result.stage = "FINISHED";


    } catch (error) {

        result.status = "ERROR";

        result.error = error.message;


    } finally {

        result.finishedAt = new Date().toISOString();


        result.durationMs = taskStart === null

            ? null

            : performance.now() - taskStart;


    }


    return result;

}
    