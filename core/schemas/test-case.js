
import * as z from "zod/v4";
import { hasStructuredOracle, matchesStructuredOracle } from "../execution/oracle-catalog.js";

import {
    TestType,
    Priority,
    ExecutionMode
} from "./enums.js";

export const TestStepSchema = z.object({

    order: z.number().int().positive(),

    action: z.string().trim().min(1),

    expectedResult: z.string().trim().min(1)

}).strict();

export const TestCaseSchema = z.object({

    id: z.string().regex(/^(ACC|USA)-\d{3,}$/),

    title: z.string().trim().min(1),

    objective: z.string().trim().min(1),

    type: TestType,

    priority: Priority,

    mandatory: z.boolean().default(true),

    requirementIds: z.array(
        z.string().regex(/^REQ-\d{3,}$/)
    ).min(1),

    criterionIds: z.array(
        z.string().trim().min(1)
    ).min(1),

    preconditions: z.array(
        z.string().trim().min(1)
    ),

    testData: z.record(
        z.string(),
        z.json()
    ),

    steps: z.array(
        TestStepSchema
    ).min(1),

    expectedResult: z.string().trim().min(1),

    executionMode: ExecutionMode,

    status: z.literal("DESIGNED").default("DESIGNED")

 }).strict().superRefine((c, ctx) => {
    if (hasStructuredOracle(c) && !matchesStructuredOracle(c, c.testData.oracleContract?.oracleId)) {
        ctx.addIssue({code:"custom", path:["testData","oracleContract"], message:"Contrato de oráculo desconocido, incompatible o alterado"});
    }
});
