
import * as z from "zod/v4";

export const EvidenceType = z.enum([
    "SCREENSHOT",
    "JSON_REPORT",
    "HTML_SNAPSHOT",
    "LOG",
    "VIDEO",
    "MANUAL_RECORD",
    "METRIC"
]);

export const EvidenceSource = z.enum([
    "TOOL",
    "HUMAN"
]);

export const Sha256Schema = z.string()
    .regex(/^[a-f0-9]{64}$/);

export const EvidencePathSchema = z.string()
    .regex(
        /^evidences\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/
    )
    .refine(
        value => value.split("/").every(
            part => part !== "." && part !== ".."
        ),
        "La ruta debe permanecer dentro de evidences/"
    );

export const EvidenceSchema = z.object({

    id: z.uuid(),

    executionId: z.uuid(),

    testCaseId: z.string()
        .regex(/^(ACC|USA)-\d{3,}$/),

    type: EvidenceType,

    source: EvidenceSource,

    producer: z.string().trim().min(1),

    description: z.string().trim().min(1),

    artifactPath: EvidencePathSchema,

    sha256: Sha256Schema,

    capturedAt: z.iso.datetime(),

    metadata: z.record(
        z.string(),
        z.json()
    ).default({})

}).strict();
