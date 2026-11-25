
import * as z from "zod/v4";

import {
    TestStatus,
    ExecutionMode
} from "./enums.js";

const attemptedStatuses = new Set([
    "PASSED",
    "FAILED",
    "ERROR",
    "INCONCLUSIVE"
]);

const explanationStatuses = new Set([
    "BLOCKED",
    "ERROR",
    "INCONCLUSIVE",
    "MANUAL_REQUIRED",
    "NOT_APPLICABLE"
]);

export const TestResultSchema = z.object({

    testCaseId: z.string()
        .regex(/^(ACC|USA)-\d{3,}$/),

    executionMode: ExecutionMode,

    status: TestStatus,

    attempted: z.boolean(),

    startedAt: z.iso.datetime().optional(),

    finishedAt: z.iso.datetime().optional(),

    durationMs: z.number()
        .nonnegative()
        .optional(),

    observedResult: z.string()
        .trim()
        .min(1)
        .optional(),

    reason: z.string()
        .trim()
        .min(1)
        .optional(),

    evidenceIds: z.array(
        z.uuid()
    ).default([])

}).strict().superRefine((result, ctx) => {

    const isVerdict = [
        "PASSED",
        "FAILED"
    ].includes(result.status);

    const requiresAttempt = attemptedStatuses.has(
        result.status
    );

    if (result.status === "RUNNING") {

        ctx.addIssue({
            code: "custom",
            path: ["status"],
            message:
                "Este modelo registra resultados finalizados o pendientes"
        });

    }

    if (result.attempted !== requiresAttempt) {

        ctx.addIssue({
            code: "custom",
            path: ["attempted"],
            message:
                "El estado no coincide con el intento de ejecución"
        });

    }

    if (result.attempted) {

        for (const field of [
            "startedAt",
            "finishedAt",
            "durationMs"
        ]) {

            if (result[field] === undefined) {

                ctx.addIssue({
                    code: "custom",
                    path: [field],
                    message:
                        "Campo obligatorio para una prueba intentada"
                });

            }

        }

    } else {

        for (const field of [
            "startedAt",
            "finishedAt",
            "durationMs",
            "observedResult"
        ]) {

            if (result[field] !== undefined) {

                ctx.addIssue({
                    code: "custom",
                    path: [field],
                    message:
                        "No se permiten observaciones o tiempos sin ejecución"
                });

            }

        }

    }

    if (
        result.startedAt &&
        result.finishedAt &&
        Date.parse(result.finishedAt) <
        Date.parse(result.startedAt)
    ) {

        ctx.addIssue({
            code: "custom",
            path: ["finishedAt"],
            message:
                "La finalización no puede ser anterior al inicio"
        });

    }

    if (isVerdict && !result.observedResult) {

        ctx.addIssue({
            code: "custom",
            path: ["observedResult"],
            message:
                "Un veredicto requiere un resultado observado"
        });

    }

    if (
        isVerdict &&
        result.evidenceIds.length === 0
    ) {

        ctx.addIssue({
            code: "custom",
            path: ["evidenceIds"],
            message:
                "No se permite un veredicto sin evidencia"
        });

    }

    if (
        explanationStatuses.has(result.status) &&
        !result.reason
    ) {

        ctx.addIssue({
            code: "custom",
            path: ["reason"],
            message:
                "Este estado requiere una justificación"
        });

    }

    if (
        new Set(result.evidenceIds).size !==
        result.evidenceIds.length
    ) {

        ctx.addIssue({
            code: "custom",
            path: ["evidenceIds"],
            message:
                "Existen referencias de evidencia duplicadas"
        });

    }

});
