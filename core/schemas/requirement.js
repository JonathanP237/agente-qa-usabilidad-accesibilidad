
import * as z from "zod/v4";

import {
    Priority,
    RequirementSource
} from "./enums.js";

export const RequirementSchema = z.object({

    id: z.string().regex(/^REQ-\d{3,}$/),

    title: z.string().trim().min(1),

    description: z.string().trim().min(1),

    source: RequirementSource,

    sourceReference: z.string().trim().min(1),

    priority: Priority,

    mandatory: z.boolean().default(true)

}).strict();
