import {resolveTarget,restrictLocalContext} from '../config/web-target.js';
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

const TARGETS = Object.freeze({
    "1.0.0": "http://127.0.0.1:3000/v1/",
    "1.0.1": "http://127.0.0.1:3000/v2/"
});
const VIEWPORTS = Object.freeze({
    desktop: Object.freeze({ width: 1440, height: 900 }),
    mobile: Object.freeze({ width: 390, height: 844 })
});
const DEFAULT_REPORTS_ROOT = fileURLToPath(
    new URL("../../reports/mcp-accessibility/", import.meta.url)
);
const LIMITATIONS = [
    "Solo se evalúa el estado inicial cargado del laboratorio autorizado.",
    "Mobile representa una resolución de pantalla, no un dispositivo físico.",
    "El escaneo automatizado no demuestra conformidad integral con WCAG.",
    "Las ocurrencias de nodos no equivalen a defectos únicos."
];

function errorMessage(error) {
    return error instanceof Error ? error.message : String(error);
}

// Las cifras se obtienen exclusivamente del resultado del escáner.
function compactScan(scan) {
    if (scan?.status !== "SCANNED" || !Array.isArray(scan.violations)) {
        throw new TypeError("El escáner no devolvió un resultado SCANNED válido");
    }
    const categories = scan.summary?.categories;
    for (const name of ["violations", "passes", "incomplete", "inapplicable"]) {
        for (const key of ["ruleCount", "nodeOccurrences"]) {
            const value = categories?.[name]?.[key];
            if (!Number.isSafeInteger(value) || value < 0) {
                throw new TypeError(`Métrica inválida: ${name}.${key}`);
            }
        }
    }
    const violations = scan.violations.map(rule => {
        if (typeof rule.ruleId !== "string" ||
            !Number.isSafeInteger(rule.affectedNodeCount) ||
            rule.affectedNodeCount < 0 ||
            !Array.isArray(rule.wcagCriterionTags)) {
            throw new TypeError("Infracción normalizada inválida");
        }
        return {
            ruleId: rule.ruleId,
            impact: rule.impact,
            nodes: rule.affectedNodeCount,
            wcag: rule.wcagCriterionTags
        };
    });
    if (violations.length !== categories.violations.ruleCount ||
        violations.reduce((sum, rule) => sum + rule.nodes, 0) !== categories.violations.nodeOccurrences) {
        throw new Error("Las infracciones no coinciden con el resumen del escáner");
    }
    return {
        summary: {
            violationRules: categories.violations.ruleCount,
            violationNodes: categories.violations.nodeOccurrences,
            passRules: categories.passes.ruleCount,
            incompleteRules: categories.incomplete.ruleCount,
            inapplicableRules: categories.inapplicable.ruleCount,
            impactCounts: scan.summary.impactCounts
        },
        violations
    };
}

// Dependencias inyectables para probar el coordinador sin arrancar Kiro.
// En producción el adaptador proporciona Playwright, axe-core y writeJsonAtomic.
export function createAccessibilityRunner({
    launch, scanAccessibility, writeJsonAtomic,
    reportsRoot = DEFAULT_REPORTS_ROOT
}) {
    return async function runAccessibilityScan({ version, device, headed = false, targetUrl: webUrl }) {
        const targetUrl = resolveTarget(version,webUrl);
        if (!Object.hasOwn(VIEWPORTS, device)) throw new TypeError("Dispositivo inválido");
        if (typeof headed !== "boolean") throw new TypeError("headed debe ser booleano");

        const invocationId = randomUUID();
        const viewport = { ...VIEWPORTS[device] };
        const directory = join(reportsRoot, invocationId);
        const reportPath = join(directory, "accessibility.json");
        const screenshotPath = join(directory, "page.png");
        const start = performance.now();
        const metadata = {
            invocationId, source: "MCP_TOOL", version, device, targetUrl,
            target: { version, url: targetUrl }, scenarioId: "INITIAL",
            viewport, browser: "Chromium", headed,
            invocationStartedAt: new Date().toISOString()
        };
        const browserErrors = [];
        const cleanupErrors = [];
        let browser, context, scan, compact;
        let scanAttempted = false;
        let screenshot = null;
        let evidenceError = null;
        let stage = "OUTPUT_DIRECTORY";
        let failure = null;
        let browserVersion = null;

        try {
            await mkdir(directory, { recursive: true });
            stage = "BROWSER_LAUNCH";
            browser = await launch({ headless: !headed, timeout: 15000 });
            browserVersion = browser.version();
            stage = "BROWSER_CONTEXT";
            context = await browser.newContext({ viewport, locale: "es-CO", ...(webUrl?{serviceWorkers:"block"}:{}) });
            if(webUrl)await restrictLocalContext(context,targetUrl);
            const page = await context.newPage();
            page.setDefaultTimeout(5000);
            page.on("pageerror", error => browserErrors.push(errorMessage(error)));

            stage = "NAVIGATION";
            const response = await page.goto(targetUrl, { waitUntil: "load", timeout: 15000 });
            if (response?.status() !== 200) throw new Error("La página no respondió con HTTP 200");
            if (page.url() !== targetUrl) throw new Error("La página redirigió a otro destino");

            // Un fallo de captura no invalida automáticamente el escaneo técnico.
            try {
                await page.screenshot({ path: screenshotPath, fullPage: true, timeout: 5000 });
                screenshot = "page.png";
            } catch (error) {
                evidenceError = errorMessage(error);
            }

            stage = "ACCESSIBILITY_SCAN";
            if (page.url() !== targetUrl) throw new Error("La página cambió de destino antes del escaneo");
            scanAttempted = true;
            scan = await scanAccessibility(page);
            if (page.url() !== targetUrl || scan?.url !== targetUrl) {
                throw new Error("El escaneo no corresponde al destino autorizado");
            }
            stage = "RESULT_VALIDATION";
            compact = compactScan(scan);
        } catch (error) {
            failure = { failedStage: stage, error: errorMessage(error) };
        } finally {
            if (context) {
                try { await context.close(); }
                catch (error) { cleanupErrors.push({ resource: "context", error: errorMessage(error) }); }
            }
            if (browser) {
                try { await browser.close(); }
                catch (error) { cleanupErrors.push({ resource: "browser", error: errorMessage(error) }); }
            }
        }

        const evidence = {
            screenshot,
            status: screenshot ? "CAPTURED" : evidenceError ? "ERROR" : "NOT_CAPTURED",
            error: evidenceError
        };
        const limitations = [...new Set([...(webUrl?LIMITATIONS.map(x=>x.replace("del laboratorio autorizado","de la página local autorizada")):LIMITATIONS), ...(Array.isArray(scan?.limitations) ? scan.limitations : [])])];
        const report = {
            ...(scan ?? {}), ...metadata,
            type: "ACCESSIBILITY_SCAN",
            status: failure ? "ERROR" : "SCANNED",
            scanAttempted,
            failedStage: failure?.failedStage ?? null,
            error: failure?.error ?? null,
            browserVersion, browserErrors, cleanupErrors,
            screenshot, evidence, limitations,
            totalDurationMs: performance.now() - start,
            invocationFinishedAt: new Date().toISOString()
        };

        // Nunca se devuelve una ruta de informe como existente si no se pudo guardar.
        try {
            await writeJsonAtomic(reportPath, report);
        } catch (error) {
            return {
                ...metadata, type: "ACCESSIBILITY_SCAN", status: "ERROR",
                failedStage: "PERSISTENCE", error: errorMessage(error),
                scanAttempted, scanStatus: report.status, scanError: report.error,
                summary: null, violations: null, reportPath: null,
                evidence, cleanupErrors, limitations
            };
        }

        return {
            ...metadata, type: "ACCESSIBILITY_SCAN", status: report.status,
            scanAttempted, failedStage: report.failedStage, error: report.error,
            standard: failure ? null : scan.standard,
            targetLevel: failure ? null : scan.targetLevel,
            engine: failure ? null : scan.engine,
            durationMs: failure ? null : scan.durationMs,
            totalDurationMs: report.totalDurationMs,
            summary: failure ? null : compact.summary,
            violations: failure ? null : compact.violations,
            reportPath, evidence, browserErrorCount: browserErrors.length,
            cleanupErrors, limitations
        };
    };
}
