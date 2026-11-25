
import { join } from "node:path";

import { fileURLToPath } from "node:url";

import {
    TestPlanSchema
} from "../schemas/test-plan.js";

import {
    hashObject
} from "../utils/hash.js";

import {
    writeJsonAtomic,
    readJson
} from "./json-storage.js";


// Directorio de almacenamiento predeterminado.

export const DEFAULT_STORAGE_ROOT = fileURLToPath(
    new URL("../../reports/", import.meta.url)
);


// Valida el identificador antes de construir rutas.

export function validatePlanId(planId) {

    if (
        typeof planId !== "string" ||
        !/^PLAN-\d{3,}$/.test(planId)
    ) {

        throw new Error(
            "Identificador de plan inválido"
        );

    }

    return planId;

}


// Construye la ruta de almacenamiento de un plan.

export function getPlanPath(
    planId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    validatePlanId(planId);

    return join(
        storageRoot,
        "test-plans",
        planId,
        "plan.json"
    );

}


// Valida, almacena y calcula el hash de un plan.

export async function savePlan(
    input,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const plan = TestPlanSchema.parse(input);

    const planHash = hashObject(plan);

    const filePath = getPlanPath(
        plan.id,
        storageRoot
    );

    await writeJsonAtomic(
        filePath,
        plan
    );

    return {
        plan,
        planHash,
        filePath
    };

}


// Recupera y valida un plan almacenado.

export async function loadPlan(
    planId,
    storageRoot = DEFAULT_STORAGE_ROOT
) {

    const filePath = getPlanPath(
        planId,
        storageRoot
    );

    const plan = await readJson(
        filePath,
        TestPlanSchema
    );

    if (plan.id !== planId) {

        throw new Error(
            "El identificador almacenado no coincide con el solicitado"
        );

    }

    return {
        plan,
        planHash: hashObject(plan),
        filePath
    };

}
