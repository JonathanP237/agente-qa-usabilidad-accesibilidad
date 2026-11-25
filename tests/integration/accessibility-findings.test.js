import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { requireDirectory, readRegularJson } from "../../core/storage/execution-paths.js";
import { writeJsonAtomic } from "../../core/storage/json-storage.js";
import { createAccessibilityFindingReader } from "../../core/browser/accessibility-findings.js";
import { normalizeViolation, summarizeAccessibilityResults } from "../../core/browser/accessibility-scanner.js";

test("Consulta un informe normalizado y persistido con los componentes reales del proyecto", async t => {
    const base = await mkdtemp(join(tmpdir(), "uxa-findings-integration-"));
    t.after(() => rm(base, {recursive: true, force: true}));
    const root = join(base, "reports", "mcp-accessibility");
    const invocationId = randomUUID();
    const path = join(root, invocationId, "accessibility.json");
    const rule = { id: "image-alt", impact: "critical", description: "Images have alternate text", help: "Provide alternate text", helpUrl: "https://example.test/image-alt", tags: ["wcag111", "wcag2a"], nodes: [{target: ["#product"], html: '<img id="product">', impact: "critical", failureSummary: "Missing alt", any: [], all: [], none: []}] };
    const raw = { violations: [rule], passes: [], incomplete: [], inapplicable: [] };
    await writeJsonAtomic(path, { type: "ACCESSIBILITY_SCAN", status: "SCANNED", source: "MCP_TOOL", invocationId, scanAttempted: true, version: "1.0.0", device: "desktop", scenarioId: "INITIAL", summary: summarizeAccessibilityResults(raw), violations: raw.violations.map(normalizeViolation), rawResults: raw });
    const before = await readFile(path, "utf8");
    const read = createAccessibilityFindingReader({ requireDirectory, readRegularJson, reportsRoot: root });
    const result = await read({invocationId, ruleId: "image-alt"});
    assert.equal(result.status, "FOUND"); assert.equal(result.pagination.totalNodes, 1); assert.deepEqual(result.nodes[0].target, ["#product"]); assert.deepEqual(result.wcagCriterionTags, ["wcag111"]); assert.equal(await readFile(path, "utf8"), before);
});
