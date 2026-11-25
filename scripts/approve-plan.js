
import {
    createInterface
} from "node:readline/promises";

import {
    stdin,
    stdout
} from "node:process";

import {
    loadPlan
} from "../core/storage/plan-store.js";

import {
    approvePlan
} from "../core/storage/approval-store.js";


async function main() {

    const planId = process.argv[2];

    if (!planId) {

        throw new Error(
            "Uso: pnpm approve PLAN-001"
        );

    }

    if (!stdin.isTTY || !stdout.isTTY) {

        throw new Error(
            "La aprobación requiere una terminal interactiva"
        );

    }

    const current = await loadPlan(planId);

    console.log("\n=================================");
    console.log(" REVISIÓN HUMANA DEL PLAN");
    console.log("=================================\n");

    console.log(
        JSON.stringify(current.plan, null, 2)
    );

    console.log("\nHash SHA-256 del plan:");

    console.log(current.planHash);

    const readline = createInterface({
        input: stdin,
        output: stdout
    });

    try {

        const approvedBy = (
            await readline.question(
                "\nNombre del responsable: "
            )
        ).trim();

        if (!approvedBy) {

            throw new Error(
                "Debe identificar al responsable"
            );

        }

        const comments = (
            await readline.question(
                "Observaciones (opcional): "
            )
        ).trim();

        const confirmation = await readline.question(

            "\nEscriba APROBAR para autorizar el plan: "

        );

        if (confirmation.trim() !== "APROBAR") {

            console.log(
                "\nOperación cancelada. El plan no fue aprobado."
            );

            return;

        }

        const result = await approvePlan({

            planId,

            approvedBy,

            reviewedHash: current.planHash,

            comments: comments || undefined

        });

        console.log("\nPlan aprobado correctamente.");

        console.log(
            JSON.stringify(
                result.approval,
                null,
                2
            )
        );

        console.log(
            "\nAprobación almacenada en:"
        );

        console.log(result.filePath);

    } finally {

        readline.close();

    }

}

main().catch(error => {

    console.error(
        "\nError:",
        error.message
    );

    process.exitCode = 1;

});
