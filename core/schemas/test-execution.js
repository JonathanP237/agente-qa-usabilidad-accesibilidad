
import * as z from "zod/v4";

import {
    EvidenceSchema,
    Sha256Schema
} from "./evidence.js";

import {
    TestResultSchema
} from "./test-result.js";

export const ExecutionStatus = z.enum([
    "RUNNING",
    "COMPLETED",
    "INTERRUPTED"
]);

export const TestExecutionSchema = z.object({

    id: z.uuid(),

    planId: z.string()
        .regex(/^PLAN-\d{3,}$/),

    planHash: Sha256Schema,

    productVersion: z.string()
        .trim().min(1),

    environment: z.object({

        baseUrl: z.url().refine(
            value => ["http:", "https:"].includes(
                new URL(value).protocol
            )
        ),

        browser: z.string().trim().min(1),

        browserVersion: z.string().trim().min(1),

        operatingSystem: z.string().trim().min(1)

    }).strict(),

    status: ExecutionStatus,

    startedAt: z.iso.datetime(),

    finishedAt: z.iso.datetime().optional(),

    results: z.array(
        TestResultSchema
    ),

    evidences: z.array(
        EvidenceSchema
    ).default([])

}).strict().superRefine((execution, ctx) => {

    const start = Date.parse(execution.startedAt);

    const end = execution.finishedAt
        ? Date.parse(execution.finishedAt)
        : Infinity;

    if (
        execution.status !== "RUNNING" &&
        !execution.finishedAt
    ) {

        ctx.addIssue({
            code: "custom",
            path: ["finishedAt"],
            message:
                "Una corrida finalizada requiere fecha de cierre"
        });

    }

    if (
        execution.status === "RUNNING" &&
        execution.finishedAt
    ) {

        ctx.addIssue({
            code: "custom",
            path: ["finishedAt"],
            message:
                "Una corrida activa no puede tener fecha de cierre"
        });

    }

    if (end < start) {

        ctx.addIssue({
            code: "custom",
            path: ["finishedAt"],
            message:
                "La fecha final es anterior a la fecha inicial"
        });

    }

    if (
        execution.status === "COMPLETED" &&
        execution.results.length === 0
    ) {

        ctx.addIssue({
            code: "custom",
            path: ["results"],
            message:
                "Una corrida completada debe registrar resultados"
        });

    }

    const evidenceMap = new Map();

    execution.evidences.forEach((evidence, index) => {

        if (evidenceMap.has(evidence.id)) {

            ctx.addIssue({
                code: "custom",
                path: ["evidences", index, "id"],
                message: "Evidencia duplicada"
            });

        }

        evidenceMap.set(evidence.id, evidence);

        if (evidence.executionId !== execution.id) {

            ctx.addIssue({
                code: "custom",
                path: [
                    "evidences",
                    index,
                    "executionId"
                ],
                message:
                    "La evidencia pertenece a otra ejecución"
            });

        }

        const captured = Date.parse(
            evidence.capturedAt
        );

        if (captured < start || captured > end) {

            ctx.addIssue({
                code: "custom",
                path: [
                    "evidences",
                    index,
                    "capturedAt"
                ],
                message:
                    "Evidencia fuera del intervalo de la corrida"
            });

        }

    });

    const seenCases = new Set();
    const referencedEvidence = new Set();

    execution.results.forEach((result, index) => {

        if (seenCases.has(result.testCaseId)) {

            ctx.addIssue({
                code: "custom",
                path: [
                    "results",
                    index,
                    "testCaseId"
                ],
                message:
                    "El caso ya tiene un resultado en esta corrida"
            });

        }

        seenCases.add(result.testCaseId);

        if (result.attempted) {

            if (
                Date.parse(result.startedAt) < start ||
                Date.parse(result.finishedAt) > end
            ) {

                ctx.addIssue({
                    code: "custom",
                    path: ["results", index],
                    message:
                        "Resultado fuera del intervalo de la corrida"
                });

            }

        }

        const validEvidences = [];

        for (const evidenceId of result.evidenceIds) {

            const evidence = evidenceMap.get(
                evidenceId
            );

            referencedEvidence.add(evidenceId);

            if (!evidence) {

                ctx.addIssue({
                    code: "custom",
                    path: [
                        "results",
                        index,
                        "evidenceIds"
                    ],
                    message:
                        `La evidencia ${evidenceId} no existe`
                });

                continue;

            }

            if (
                evidence.testCaseId !== result.testCaseId ||
                evidence.executionId !== execution.id
            ) {

                ctx.addIssue({
                    code: "custom",
                    path: [
                        "results",
                        index,
                        "evidenceIds"
                    ],
                    message:
                        "La evidencia pertenece a otro caso o corrida"
                });

                continue;

            }

            validEvidences.push(evidence);

        }

        if (["PASSED", "FAILED"].includes(result.status)) {

            const requiredSource =
                result.executionMode === "MANUAL"
                    ? "HUMAN"
                    : "TOOL";

            if (
                !validEvidences.some(
                    evidence => evidence.source === requiredSource && (
                        result.executionMode !== "AI_ASSISTED" || (
                            evidence.type === "JSON_REPORT" &&
                            evidence.producer === "planned_walkthrough" &&
                            z.uuid().safeParse(evidence.metadata?.sessionId).success &&
                            evidence.metadata?.goalId === "GOAL-CART-001" &&
                            evidence.metadata?.planHash === execution.planHash
                        )
                    )
                )
            ) {

                ctx.addIssue({
                    code: "custom",
                    path: [
                        "results",
                        index,
                        "evidenceIds"
                    ],
                    message:
                        `El veredicto requiere evidencia de tipo ${requiredSource}`
                });

            }

        }

    });

    execution.evidences.forEach((evidence, index) => {

        if (!referencedEvidence.has(evidence.id)) {

            ctx.addIssue({
                code: "custom",
                path: ["evidences", index],
                message:
                    "La evidencia no está asociada a un resultado"
            });

        }

    });

});
