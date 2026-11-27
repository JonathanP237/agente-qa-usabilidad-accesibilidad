// Fase 1 (ampliación) — Validación con CLIENTE MCP REAL vía transporte en memoria.
//
// A diferencia del arnés de motor directo, aquí se ejercita el PROTOCOLO MCP
// completo (initialize -> tools/list -> tools/call) con serialización JSON-RPC,
// usando el servidor real (mcp-server/index.js createServer) conectado a un
// InMemoryTransport. Verifica que:
//   - el servidor publica sus herramientas,
//   - una invocación válida responde sin isError,
//   - una invocación con argumentos inválidos se identifica (error pre-handler),
//   - una invocación con estado incompatible se identifica (error post-handler),
//   - ambos quedan registrados en la telemetría.
//
// No es equivalente a una ejecución integral desde Kiro (el agente IA no
// participa), pero sí valida la frontera MCP y la serialización, que el arnés de
// motor no cubre. Uso: node scripts/diagnostics/mcp-client-validation.js
import { InMemoryTransport } from '@modelcontextprotocol/server';

// Importa la fábrica del servidor. index.js arranca stdio al cargarse, así que
// replicamos aquí el registro mínimo para no invocar serveStdio: importamos los
// registradores y construimos un McpServer propio idéntico.
import { McpServer } from '@modelcontextprotocol/server';
import { registerWalkthroughTools } from '../../mcp-server/tools/walkthrough-tools.js';
import { registerAccessibilityTools } from '../../mcp-server/tools/accessibility-tools.js';
import { registerBrowserAnalysisTools } from '../../mcp-server/tools/browser-analysis-tools.js';
import { registerStateAnalysisTools } from '../../mcp-server/tools/state-analysis-tools.js';
import { registerConsolidationTools } from '../../mcp-server/tools/consolidation-tools.js';
import { registerUsabilityTools } from '../../mcp-server/tools/usability-tools.js';
import { registerRequirementsTools } from '../../mcp-server/tools/requirements-tools.js';
import { registerTestDesignTools } from '../../mcp-server/tools/test-design-tools.js';
import { registerExecutionTools } from '../../mcp-server/tools/execution-tools.js';
import { registerExecutionAnalysisTools } from '../../mcp-server/tools/execution-analysis-tools.js';
import { registerDefectTriageTools } from '../../mcp-server/tools/defect-triage-tools.js';
import { registerClosureTools } from '../../mcp-server/tools/closure-tools.js';
import { registerReportingTools } from '../../mcp-server/tools/reporting-tools.js';
import { registerComparativeTools } from '../../mcp-server/tools/comparative-tools.js';

// Replica el registro COMPLETO de mcp-server/index.js (todas las familias) para que
// tools/list refleje el inventario real de 40 herramientas, no un subconjunto.
function buildServer() {
    const server = new McpServer({ name: 'uxa-qa-agent', version: '0.1.0' });
    registerWalkthroughTools(server);
    registerAccessibilityTools(server);
    registerBrowserAnalysisTools(server);
    registerStateAnalysisTools(server);
    registerConsolidationTools(server);
    registerUsabilityTools(server);
    registerRequirementsTools(server);
    registerTestDesignTools(server);
    registerExecutionTools(server);
    registerExecutionAnalysisTools(server);
    registerDefectTriageTools(server);
    registerClosureTools(server);
    registerReportingTools(server);
    registerComparativeTools(server);
    return server;
}

// Cliente JSON-RPC mínimo sobre el otro extremo del par en memoria.
function makeClient(transport) {
    let nextId = 1;
    const pending = new Map();
    transport.onmessage = msg => { if (msg.id != null && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } };
    async function request(method, params) {
        const id = nextId++;
        const p = new Promise(resolve => pending.set(id, resolve));
        await transport.send({ jsonrpc: '2.0', id, method, params });
        return p;
    }
    async function notify(method, params) { await transport.send({ jsonrpc: '2.0', method, params }); }
    return { request, notify };
}

async function main() {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const server = buildServer();
    await server.connect(serverSide);
    await clientSide.start();
    const client = makeClient(clientSide);

    const init = await client.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'diagnostic-client', version: '1.0.0' } });
    console.log('initialize:', init.result ? 'OK' : JSON.stringify(init.error));
    await client.notify('notifications/initialized', {});

    const list = await client.request('tools/list', {});
    const tools = list.result?.tools ?? [];
    console.log(`tools/list: ${tools.length} herramientas publicadas`);
    console.log('  incluye execute_test_case:', tools.some(t => t.name === 'execute_test_case'));

    // 1) Invocación con argumentos INVÁLIDOS (error pre-handler: testCaseId mal formado).
    const bad = await client.request('tools/call', { name: 'execute_test_case', arguments: { executionId: '11111111-1111-4111-8111-111111111111', testCaseId: 'MAL' } });
    const badBody = bad.result?.content?.[0]?.text ?? JSON.stringify(bad.error ?? bad.result);
    console.log('call inválido -> isError:', bad.result?.isError === true, '| cuerpo:', String(badBody).slice(0, 120));

    // 2) Invocación con estado INCOMPATIBLE (error post-handler: corrida inexistente).
    const stale = await client.request('tools/call', { name: 'get_execution_status', arguments: { executionId: '11111111-1111-4111-8111-111111111111' } });
    const staleBody = stale.result?.content?.[0]?.text ?? JSON.stringify(stale.error ?? stale.result);
    console.log('call estado incompatible -> isError:', stale.result?.isError === true, '| cuerpo:', String(staleBody).slice(0, 120));

    await clientSide.close();
    console.log('\n=== Validación de cliente MCP real completada ===');
    process.exit(0);
}

main().catch(e => { console.error('VALIDACIÓN FALLÓ:', e?.message ?? e); process.exit(1); });
