
import * as z from "zod/v4";

import {
    TestType,
    Priority
} from "./enums.js";

export const Severity = z.enum([
    "CRITICAL",
    "HIGH",
    "MEDIUM",
    "LOW"
]);

export const DefectStatus = z.enum([
    "OPEN",
    "IN_REVIEW",
    "IN_PROGRESS",
    "FIXED_PENDING_RETEST",
    "VERIFIED_CLOSED",
    "REOPENED"
]);

export const DefectSchema = z.object({

    id: z.string()
        .regex(/^DEF-\d{3,}$/),

    executionId: z.uuid(),

    title: z.string()
        .trim().min(1),

    description: z.string()
        .trim().min(1),

    type: TestType,

    severity: Severity,

    priority: Priority,

    testCaseIds: z.array(
        z.string().regex(/^(ACC|USA)-\d{3,}$/)
    ).min(1),

    criterionIds: z.array(
        z.string().trim().min(1)
    ).min(1),

    pageUrl: z.url().refine(
        value => /^https?:\/\//i.test(value),
        "La página debe utilizar HTTP o HTTPS"
    ),

    affectedElement: z.string()
        .trim().min(1)
        .optional(),

    stepsToReproduce: z.array(
        z.string().trim().min(1)
    ).min(1),

    expectedResult: z.string()
        .trim().min(1),

    actualResult: z.string()
        .trim().min(1),

    impact: z.string()
        .trim().min(1),

    recommendation: z.string()
        .trim().min(1),

    evidenceIds: z.array(
        z.uuid()
    ).min(1),

    detectedAt: z.iso.datetime(),

    status: z.literal("OPEN").default("OPEN")

}).strict().superRefine((defect, ctx) => {

    for (const field of [
        "testCaseIds",
        "criterionIds",
        "evidenceIds"
    ]) {

        const values = defect[field];

        if (new Set(values).size !== values.length) {

            ctx.addIssue({
                code: "custom",
                path: [field],
                message:
                    `Existen referencias duplicadas en ${field}`
            });

        }

    }

});
