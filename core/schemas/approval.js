
import * as z from "zod/v4";

import {
    Sha256Schema
} from "./evidence.js";

export const ApprovalSchema = z.object({

    id: z.uuid(),

    planId: z.string()
        .regex(/^PLAN-\d{3,}$/),

    planHash: Sha256Schema,

    approvedBy: z.string()
        .trim().min(1),

    approvedAt: z.iso.datetime(),

    decision: z.literal("APPROVED"),

    comments: z.string()
        .trim().min(1)
        .optional()

}).strict();
