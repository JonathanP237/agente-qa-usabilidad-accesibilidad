
import { scanAccessibility } from "./accessibility-scanner.js";

import { performance } from "node:perf_hooks";


export async function scanPageState(
    page,
    {
        prepare = async () => ({}),
        capture = null,
        scanner = scanAccessibility
    } = {}
) {

    const startedAt = new Date().toISOString();

    const start = performance.now();

    let stage = "PREPARATION";

    let observedState = null;

    let screenshot = null;

    let scanAttempted = false;


    try {

        // 1. Preparar y comprobar el estado solicitado.

        observedState = await prepare(page);


        // 2. Capturar evidencia visual del estado.

        stage = "EVIDENCE";

        if (capture) {

            screenshot = await capture(page);

        }


        // 3. Ejecutar axe-core.

        stage = "ACCESSIBILITY_SCAN";

        scanAttempted = true;

        const scan = await scanner(page);


        return {

            ...scan,

            observedState,

            screenshot,

            scanAttempted,

            viewport: page.viewportSize(),

            operationStartedAt: startedAt,

            totalDurationMs: performance.now() - start

        };


    } catch (error) {

        return {

            type: "ACCESSIBILITY_STATE_SCAN",

            status: "ERROR",

            failedStage: stage,

            scanAttempted,

            observedState,

            screenshot,

            error: error.message,

            viewport: page.viewportSize(),

            startedAt,

            finishedAt: new Date().toISOString(),

            totalDurationMs: performance.now() - start

        };

    }

}
