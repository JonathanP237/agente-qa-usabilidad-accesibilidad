import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, lstat, symlink, rm, rename, truncate } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createAccessibilityFindingReader } from "../../core/browser/accessibility-findings.js";

// Dobles de las dependencias de almacenamiento, sobre archivos temporales reales.
async function requireDirectory(path) {
    const info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Directorio no seguro");
}
async function readRegularJson(path) {
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error("Archivo no seguro");
    return JSON.parse(await readFile(path, "utf8"));
}
const RULE = "label-content-name-mismatch";
async function fixture(t) {
    const base = await mkdtemp(join(tmpdir(), "uxa-findings-"));
    t.after(() => rm(base, { recursive: true, force: true }));
    const root = join(base, "reports", "mcp-accessibility");
    const id = randomUUID();
    const directory = join(root, id);
    const path = join(directory, "accessibility.json");
    await mkdir(directory, { recursive: true });
    const nodes = ["headphones", "keyboard", "mouse"].map(name => ({
        target: [`button[data-add="${name}"]`], html: `<button data-add="${name}">Agregar al carrito</button>`,
        impact: "serious", failureSummary: "Text inside the element is not included in the accessible name"
    }));
    const report = { type: "ACCESSIBILITY_SCAN", source: "MCP_TOOL", invocationId: id, status: "SCANNED", scanAttempted: true,
        version: "1.0.1", device: "desktop", scenarioId: "INITIAL", summary: { categories: { violations: { ruleCount: 1, nodeOccurrences: 3 } } },
        violations: [{ ruleId: RULE, impact: "serious", help: "Label in name", description: "Visible text must be included", helpUrl: "https://example.test/rule", wcagCriterionTags: ["wcag253"], affectedNodeCount: 3, affectedNodes: nodes }] };
    const save = () => writeFile(path, JSON.stringify(report));
    await save();
    const read = createAccessibilityFindingReader({ requireDirectory, readRegularJson, reportsRoot: root });
    const args = { invocationId: id, ruleId: RULE };
    return { base, root, id, directory, path, report, save, read, args };
}
test("Recupera selectores originales, referencias WCAG y conserva el informe", async t => {
    const f = await fixture(t); const before = await readFile(f.path, "utf8");
    const r = await f.read(f.args);
    assert.equal(r.status, "FOUND"); assert.equal(r.pagination.totalNodes, 3);
    assert.deepEqual(r.nodes.map(n => n.target), f.report.violations[0].affectedNodes.map(n => n.target));
    assert.deepEqual(r.wcagCriterionTags, ["wcag253"]); assert.equal(r.pagination.hasMore, false);
    assert.equal(await readFile(f.path, "utf8"), before);
});
test("Pagina sin duplicar nodos y devuelve nextOffset", async t => {
    const f = await fixture(t); const a = await f.read({...f.args, limit: 2}); const b = await f.read({...f.args, offset: a.pagination.nextOffset, limit: 2});
    assert.deepEqual([...a.nodes, ...b.nodes].map(n => n.nodeIndex), [0,1,2]); assert.equal(b.pagination.nextOffset, null);
});
test("Offset fuera del rango devuelve página vacía sin inventar evidencias", async t => {
    const f = await fixture(t); const r = await f.read({...f.args, offset: 8});
    assert.equal(r.status, "FOUND"); assert.deepEqual(r.nodes, []); assert.equal(r.pagination.hasMore, false);
});
test("Rechaza rutas arbitrarias, identificadores y límites inválidos", async t => {
    const f = await fixture(t);
    for (const args of [{...f.args, invocationId: "../../etc"}, {...f.args, path: f.path}, {...f.args, ruleId: "../x"}, {...f.args, limit: 6}, {...f.args, limit: 0}, {...f.args, offset: -1}, {...f.args, offset: 1.2}]) {
        assert.equal((await f.read(args)).error.code, "INVALID_ARGUMENT");
    }
});
test("Informe inexistente y regla no detectada tienen errores diferenciados", async t => {
    const f = await fixture(t);
    assert.equal((await f.read({...f.args, invocationId: randomUUID()})).error.code, "REPORT_NOT_FOUND");
    assert.equal((await f.read({...f.args, ruleId: "image-alt"})).error.code, "RULE_NOT_FOUND");
});
test("Rechaza escaneos no completados", async t => {
    const f = await fixture(t); f.report.status = "ERROR"; await f.save();
    assert.equal((await f.read(f.args)).error.code, "SCAN_NOT_COMPLETED");
});
test("Rechaza identidad, procedencia y alcance inconsistentes", async t => {
    const f = await fixture(t);
    for (const [key,value] of [["invocationId",randomUUID()],["source","CLI"],["scenarioId","CART"]]) {
        const old = f.report[key]; f.report[key] = value; await f.save();
        assert.equal((await f.read(f.args)).error.code, "INVALID_REPORT"); f.report[key] = old;
    }
});
test("Rechaza conteos incoherentes y nodos mal formados", async t => {
    const f = await fixture(t); f.report.violations[0].affectedNodeCount = 7; await f.save();
    assert.equal((await f.read(f.args)).error.code, "INVALID_REPORT");
    f.report.violations[0].affectedNodeCount = 3; f.report.violations[0].affectedNodes[0].target = "inventado"; await f.save();
    assert.equal((await f.read(f.args)).error.code, "INVALID_REPORT");
});
test("Rechaza JSON corrupto", async t => {
    const f = await fixture(t); await writeFile(f.path, "{broken");
    assert.equal((await f.read(f.args)).error.code, "INVALID_REPORT");
});
test("Limita textos y omite selectores excesivos sin alterar los originales", async t => {
    const f = await fixture(t); const n = f.report.violations[0].affectedNodes[0]; n.html = "x".repeat(1500); n.failureSummary = "y".repeat(1500); n.target = ["a".repeat(1500)]; await f.save();
    const r = await f.read(f.args); assert.equal(r.status, "FOUND"); assert.equal(r.nodes[0].html.length, 600); assert.equal(r.nodes[0].htmlTruncated, true); assert.equal(r.nodes[0].failureSummaryTruncated, true); assert.equal(r.nodes[0].target, null); assert.equal(r.nodes[0].targetOmitted, true); assert.deepEqual(r.nodes[1].target, f.report.violations[0].affectedNodes[1].target);
});
test("Conserva los selectores anidados de axe-core", async t => {
    const f = await fixture(t); const target = [["my-component", "button"], "iframe"]; f.report.violations[0].affectedNodes[0].target = target; await f.save();
    assert.deepEqual((await f.read(f.args)).nodes[0].target, target);
});
test("Rechaza archivos y directorios enlazados fuera de la ruta autorizada", async t => {
    const f = await fixture(t); const outside = join(f.base, "outside.json"); await rename(f.path, outside);
    try { await symlink(outside, f.path, "file"); } catch (e) { if (["EPERM", "EACCES", "ENOTSUP"].includes(e.code)) return t.skip("El sistema no permite crear enlaces de archivo"); throw e; }
    assert.equal((await f.read(f.args)).error.code, "UNSAFE_REPORT"); await rm(f.path); await rename(outside, f.path);
    const outsideDir = join(f.base, "outside-dir"); await rename(f.directory, outsideDir); await symlink(outsideDir, f.directory, "junction");
    assert.equal((await f.read(f.args)).status, "ERROR");
});
test("Rechaza informes demasiado grandes antes de deserializar", async t => {
    const f = await fixture(t); await truncate(f.path, 32*1024*1024+1);
    assert.equal((await f.read(f.args)).error.code, "REPORT_TOO_LARGE");
});
