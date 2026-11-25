
import * as z from "zod/v4";

export const TestType = z.enum([
    "USABILITY",
    "ACCESSIBILITY"
]);

export const Priority = z.enum([
    "HIGH",
    "MEDIUM",
    "LOW"
]);

export const ExecutionMode = z.enum([
    "AUTOMATED",
    "AI_ASSISTED",
    "MANUAL"
]);

export const TestStatus = z.enum([
    "DESIGNED",
    "READY",
    "RUNNING",
    "PASSED",
    "FAILED",
    "BLOCKED",
    "ERROR",
    "INCONCLUSIVE",
    "MANUAL_REQUIRED",
    "NOT_APPLICABLE"
]);

export const RequirementSource = z.enum([
    "USER",
    "DOCUMENTATION",
    "STANDARD",
    "SOURCE_CODE"
]);
