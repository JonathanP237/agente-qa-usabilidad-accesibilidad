
import { join } from "node:path";

import { randomUUID } from "node:crypto";

import {
    ApprovalSchema
} from "../schemas/approval.js";

import {
    Sha256Schema
} from "../schemas/evidence.js";

import {
    DEFAULT_STORAGE_ROOT,
    validatePlanId,
    loadPlan
} from "./plan-store.js";

import {
    writeJsonAtomic,
    readJson
} from "./json-storage.js";


// Construye la ruta de una aprobación.

export function getApprovalPath(
    planId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    validatePlanId(planId);

    return join(
        storageRoot,
        "approvals",
        planId,
        "approval.json"
    );

}


// Registra la aprobación de un plan revisado.

export async function approvePlan(
    {
        planId,
        approvedBy,
        reviewedHash,
        comments
    },
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    Sha256Schema.parse(reviewedHash);

    const current = await loadPlan(
        planId,
        storageRoot
    );

    if (current.planHash !== reviewedHash) {

        throw new Error(
            "El plan cambió después de la revisión"
        );

    }

    const approval = ApprovalSchema.parse({

        id: randomUUID(),

        planId: current.plan.id,

        planHash: current.planHash,

        approvedBy,

        approvedAt: new Date().toISOString(),

        decision: "APPROVED",

        ...(comments !== undefined
            ? { comments }
            : {})

    });

    const filePath = getApprovalPath(
        planId,
        storageRoot
    );

    await writeJsonAtomic(
        filePath,
        approval
    );

    return {
        approval,
        filePath
    };

}


// Recupera una aprobación previamente registrada.

export async function loadApproval(
    planId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const filePath = getApprovalPath(
        planId,
        storageRoot
    );

    const approval = await readJson(
        filePath,
        ApprovalSchema
    );

    if (approval.planId !== planId) {

        throw new Error(
            "La aprobación pertenece a otro plan"
        );

    }

    return approval;

}


// Comprueba que un plan tenga una aprobación vigente.

export async function verifyApproval(
    planId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const current = await loadPlan(
        planId,
        storageRoot
    );

    let approval;

    try {

        approval = await loadApproval(
            planId,
            storageRoot
        );

    } catch (error) {

        if (error.code === "ENOENT") {

            throw new Error(
                "El plan no tiene una aprobación registrada",
                { cause: error }
            );

        }

        throw error;

    }

    if (current.planHash !== approval.planHash) {

        throw new Error(
            "La aprobación no corresponde al contenido actual del plan"
        );

    }

    return {
        plan: current.plan,
        planHash: current.planHash,
        approval
    };

}
