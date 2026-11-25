import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAccessibilityRunner } from "../../core/browser/accessibility-runner.js";

const INPUT = { version: "1.0.1", device: "desktop" };

async function fixture(t, options = {}) {
    const root = await mkdtemp(join(tmpdir(), "uxa-accessibility-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const calls = { launches: 0, scans: 0, contextClosed: 0, browserClosed: 0 };
    let currentUrl;
    const page = {
        setDefaultTimeout() {}, on() {}, url: () => currentUrl,
        async goto(url) {
            currentUrl = options.redirect ?? url;
            return { status: () => options.httpStatus ?? 200 };
        },
        async screenshot({ path }) {
            if (options.screenshotError) throw new Error("captura fallida");
            await writeFile(path, "fixture", "utf8"); // No es un PNG real: doble de prueba.
        }
    };
    const context = {
        newPage: async () => page,
        async close() {
            calls.contextClosed++;
            if (options.closeError) throw new Error("cierre de contexto fallido");
        }
    };
    const run = createAccessibilityRunner({
        reportsRoot: root,
        async launch(options) {
            calls.launches++;
            calls.launchOptions = options;
            return {
                version: () => "fixture",
                async newContext(options) { calls.contextOptions = options; return context; },
                async close() { calls.browserClosed++; }
            };
        },
        async scanAccessibility(page) {
            calls.scans++;
            if (options.scanError) throw new Error("escáner fallido");
            return {
                status: "SCANNED", url: page.url(), standard: "WCAG 2.2", targetLevel: "AA",
                summary: { categories: {
                    violations: { ruleCount: 1, nodeOccurrences: options.invalidCounts ? 9 : 2 },
                    passes: { ruleCount: 3, nodeOccurrences: 3 },
                    incomplete: { ruleCount: 1, nodeOccurrences: 1 },
                    inapplicable: { ruleCount: 4, nodeOccurrences: 0 }
                }, impactCounts: { serious: 2 } },
                violations: [{ ruleId: "image-alt", impact: "serious", affectedNodeCount: 2,
                    wcagCriterionTags: ["wcag111"] }],
                rawResults: { fixture: true }, durationMs: 12, limitations: []
            };
        },
        async writeJsonAtomic(path, value) {
            if (options.persistenceError) throw new Error("disco no disponible");
            await writeFile(path, JSON.stringify(value), "utf8");
        }
    });
    return { run, calls };
}

test("Conserva el informe original y devuelve un resumen coherente", async t => {
    const { run, calls } = await fixture(t);
    const result = await run(INPUT);
    assert.equal(result.status, "SCANNED");
    assert.equal(result.scanAttempted, true);
    assert.equal(result.summary.violationNodes, 2);
    assert.equal(result.summary.incompleteRules, 1);
    assert.equal(result.violations[0].ruleId, "image-alt");
    assert.equal(Object.hasOwn(result, "rawResults"), false);
    const report = JSON.parse(await readFile(result.reportPath, "utf8"));
    assert.equal(report.rawResults.fixture, true);
    assert.equal(report.summary.categories.violations.nodeOccurrences, result.summary.violationNodes);
    assert.equal(report.invocationId, result.invocationId);
    assert.equal(calls.scans, 1);
    assert.equal(calls.contextClosed, 1);
    assert.equal(calls.browserClosed, 1);
});

test("Aplica la resolución móvil y la configuración de navegador visible", async t => {
    const { run, calls } = await fixture(t);
    const result = await run({ version: "1.0.0", device: "mobile", headed: true });
    assert.equal(result.targetUrl, "http://127.0.0.1:3000/v1/");
    assert.deepEqual(calls.contextOptions.viewport, { width: 390, height: 844 });
    assert.equal(calls.launchOptions.headless, false);
});

test("Rechaza versiones no autorizadas antes de abrir el navegador", async t => {
    const { run, calls } = await fixture(t);
    await assert.rejects(run({ ...INPUT, version: "https://example.com" }), /Versión no autorizada/);
    assert.equal(calls.launches, 0);
});

test("Rechaza dispositivos inválidos antes de abrir el navegador", async t => {
    const { run, calls } = await fixture(t);
    await assert.rejects(run({ ...INPUT, device: "unknown" }), /Dispositivo inválido/);
    assert.equal(calls.launches, 0);
});

test("Registra una respuesta HTTP incorrecta sin ejecutar axe", async t => {
    const { run, calls } = await fixture(t, { httpStatus: 503 });
    const result = await run(INPUT);
    assert.equal(result.status, "ERROR");
    assert.equal(result.failedStage, "NAVIGATION");
    assert.equal(result.scanAttempted, false);
    assert.equal(result.summary, null);
    assert.equal(calls.scans, 0);
    assert.equal(calls.browserClosed, 1);
    assert.equal(JSON.parse(await readFile(result.reportPath, "utf8")).status, "ERROR");
});

test("Rechaza redirecciones fuera del destino configurado", async t => {
    const { run, calls } = await fixture(t, { redirect: "http://127.0.0.1:3000/other/" });
    const result = await run(INPUT);
    assert.equal(result.status, "ERROR");
    assert.equal(result.scanAttempted, false);
    assert.equal(calls.scans, 0);
});

test("Registra un fallo del escáner sin inventar métricas y cierra recursos", async t => {
    const { run, calls } = await fixture(t, { scanError: true });
    const result = await run(INPUT);
    assert.equal(result.status, "ERROR");
    assert.equal(result.failedStage, "ACCESSIBILITY_SCAN");
    assert.equal(result.scanAttempted, true);
    assert.equal(result.summary, null);
    assert.equal(calls.contextClosed, 1);
    assert.equal(calls.browserClosed, 1);
});

test("Conserva el resultado técnico cuando falla la captura", async t => {
    const { run } = await fixture(t, { screenshotError: true });
    const result = await run(INPUT);
    assert.equal(result.status, "SCANNED");
    assert.equal(result.evidence.status, "ERROR");
    assert.equal(result.evidence.screenshot, null);
});

test("No afirma que existe un informe cuando falla la persistencia", async t => {
    const { run, calls } = await fixture(t, { persistenceError: true });
    const result = await run(INPUT);
    assert.equal(result.status, "ERROR");
    assert.equal(result.failedStage, "PERSISTENCE");
    assert.equal(result.scanStatus, "SCANNED");
    assert.equal(result.reportPath, null);
    assert.equal(result.summary, null);
    assert.equal(calls.browserClosed, 1);
});

test("Intenta cerrar el navegador incluso si falla el cierre del contexto", async t => {
    const { run, calls } = await fixture(t, { closeError: true });
    const result = await run(INPUT);
    assert.equal(calls.browserClosed, 1);
    assert.equal(result.cleanupErrors[0].resource, "context");
});

test("Rechaza métricas inconsistentes con las infracciones", async t => {
    const { run } = await fixture(t, { invalidCounts: true });
    const result = await run(INPUT);
    assert.equal(result.status, "ERROR");
    assert.equal(result.failedStage, "RESULT_VALIDATION");
    assert.equal(result.summary, null);
});
