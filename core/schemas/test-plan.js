
import * as z from "zod/v4";

import { RequirementSchema } from "./requirement.js";
import { QualityCriterionSchema } from "./quality-criterion.js";
import { TestCaseSchema } from "./test-case.js";
import { hasStructuredOracle } from "../execution/oracle-catalog.js";

export const ScopeSchema = z.object({

    baseUrl: z.url().refine(
        url => ["http:", "https:"].includes(new URL(url).protocol),
        "El sistema debe utilizar HTTP o HTTPS"
    ),

    includedPages: z.array(
        z.string().trim().min(1)
    ).min(1),

    excludedPages: z.array(
        z.string().trim().min(1)
    ).default([]),

    limitations: z.array(
        z.string().trim().min(1)
    ).default([])

}).strict();

export const ExitCriteriaSchema = z.object({

    minimumExecutionRate: z.number().min(0).max(100),

    minimumPassRate: z.number().min(0).max(100),

    noOpenCriticalDefects: z.boolean().default(true),

    mandatoryHighPriorityMustPass: z.boolean().default(true),

    requireEvidence: z.literal(true).default(true)

}).strict();

export const TestPlanSchema = z.object({

    id: z.string().regex(/^PLAN-\d{3,}$/),

    name: z.string().trim().min(1),

    description: z.string().trim().min(1),

    objective: z.string().trim().min(1),

    productName: z.string().trim().min(1).max(100).optional(),
    productVersion: z.string().trim().min(1),

    createdAt: z.iso.datetime(),

    scope: ScopeSchema,

    requirements: z.array(
        RequirementSchema
    ).min(1),

    qualityCriteria: z.array(
        QualityCriterionSchema
    ).min(1),

    testCases: z.array(
        TestCaseSchema
    ).min(1),

    exitCriteria: ExitCriteriaSchema,

    pendingQuestions: z.array(
        z.string().trim().min(1)
    ).default([]),

    status: z.literal("DRAFT").default("DRAFT")

}).strict().superRefine((plan, ctx) => {

    if (plan.testCases.some(hasStructuredOracle) && !plan.testCases.every(hasStructuredOracle)) {
        ctx.addIssue({code:"custom", path:["testCases"], message:"No mezclar casos históricos y contratos estructurados"});
    }

    const collections = [
        ["requirements", plan.requirements],
        ["qualityCriteria", plan.qualityCriteria],
        ["testCases", plan.testCases]
    ];

    for (const [field, items] of collections) {

        const seen = new Set();

        items.forEach((item, index) => {

            if (seen.has(item.id)) {

                ctx.addIssue({
                    code: "custom",
                    path: [field, index, "id"],
                    message: `Identificador duplicado: ${item.id}`
                });

            }

            seen.add(item.id);

        });

    }

    const requirementIds = new Set(
        plan.requirements.map(requirement => requirement.id)
    );

    const criteria = new Map(
        plan.qualityCriteria.map(
            criterion => [criterion.id, criterion]
        )
    );

    plan.testCases.forEach((testCase, index) => {

        for (const requirementId of testCase.requirementIds) {

            if (!requirementIds.has(requirementId)) {

                ctx.addIssue({
                    code: "custom",
                    path: ["testCases", index, "requirementIds"],
                    message: `El requisito ${requirementId} no existe`
                });

            }

        }

        for (const criterionId of testCase.criterionIds) {

            const criterion = criteria.get(criterionId);

            if (!criterion) {

                ctx.addIssue({
                    code: "custom",
                    path: ["testCases", index, "criterionIds"],
                    message: `El criterio ${criterionId} no existe`
                });

                continue;

            }

            if (!criterion.executionModes.includes(
                testCase.executionMode
            )) {

                ctx.addIssue({
                    code: "custom",
                    path: ["testCases", index, "executionMode"],
                    message:
                        `Modalidad incompatible con ${criterionId}`
                });

            }

        }

        testCase.steps.forEach((step, stepIndex) => {

            if (step.order !== stepIndex + 1) {

                ctx.addIssue({
                    code: "custom",
                    path: [
                        "testCases",
                        index,
                        "steps",
                        stepIndex,
                        "order"
                    ],
                    message:
                        "Los pasos deben tener un orden consecutivo"
                });

            }

        });

    });

});
