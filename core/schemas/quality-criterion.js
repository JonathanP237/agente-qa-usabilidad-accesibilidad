
import * as z from "zod/v4";

import {
    TestType,
    ExecutionMode
} from "./enums.js";

export const QualityCriterionSchema = z.object({

    id: z.string().trim().min(1),

    standard: z.string().trim().min(1),

    reference: z.string().trim().min(1),

    name: z.string().trim().min(1),

    description: z.string().trim().min(1),

    category: TestType,

    conformityLevel: z.enum([
        "A",
        "AA",
        "AAA",
        "NOT_APPLICABLE"
    ]),

    executionModes: z.array(
        ExecutionMode
    ).min(1),

    sourceUrl: z.url()

}).strict();
