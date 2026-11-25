import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { chromium } from "playwright";
import { scanAccessibility } from "../../core/browser/accessibility-scanner.js";
import { writeJsonAtomic } from "../../core/storage/json-storage.js";
import { createAccessibilityRunner } from "../../core/browser/accessibility-runner.js";

// El navegador y axe-core son reales. El HTML se sirve mediante una ruta
// interceptada de Playwright: no requiere iniciar UXA Store ni abrir un puerto.
async function runnerFor(t, html) {
    const root = await mkdtemp(join(tmpdir(), "uxa-real-scan-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    return createAccessibilityRunner({
        reportsRoot: root, scanAccessibility, writeJsonAtomic,
        async launch(options) {
            const browser = await chromium.launch(options);
            return {
                version: () => browser.version(),
                close: () => browser.close(),
                async newContext(options) {
                    const context = await browser.newContext(options);
                    await context.route("http://127.0.0.1:3000/**", route => route.fulfill({
                        contentType: "text/html; charset=utf-8", body: html
                    }));
                    return context;
                }
            };
        }
    });
}

function html(image) {
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Prueba</title></head>
    <body><main><h1>Catálogo</h1>${image}</main></body></html>`;
}

test("Ejecuta axe-core realmente y guarda el resultado y PNG", async t => {
    const run = await runnerFor(t, html('<img src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E" width="30" height="30">'));
    const result = await run({ version: "1.0.0", device: "desktop" });
    assert.equal(result.status, "SCANNED", result.error ?? "");
    assert.ok(result.violations.some(rule => rule.ruleId === "image-alt"));
    const report = JSON.parse(await readFile(result.reportPath, "utf8"));
    assert.ok(report.rawResults.violations.some(rule => rule.id === "image-alt"));
    assert.equal(report.summary.categories.violations.ruleCount, result.summary.violationRules);
    assert.equal(result.evidence.status, "CAPTURED");
    const png = await readFile(join(dirname(result.reportPath), result.evidence.screenshot));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
});

test("Un texto alternativo válido elimina el hallazgo image-alt en la página controlada", async t => {
    const run = await runnerFor(t, html('<img alt="Producto de prueba" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E" width="30" height="30">'));
    const result = await run({ version: "1.0.1", device: "mobile" });
    assert.equal(result.status, "SCANNED", result.error ?? "");
    assert.equal(result.violations.some(rule => rule.ruleId === "image-alt"), false);
    assert.deepEqual(result.viewport, { width: 390, height: 844 });
    // No se afirma que la página cumpla WCAG por ausencia de esta infracción.
});
