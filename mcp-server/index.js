import { registerComparativeTools } from "./tools/comparative-tools.js";
import { registerReportingTools } from "./tools/reporting-tools.js";
import { registerClosureTools } from "./tools/closure-tools.js";
import { registerDefectTriageTools } from "./tools/defect-triage-tools.js";
import { registerAutoDefectsTools } from "./tools/auto-defects-tools.js";
import { registerQualityAnalysisTools } from "./tools/quality-analysis-tools.js";
import { registerExecutionAnalysisTools } from "./tools/execution-analysis-tools.js";
import { registerExecutionTools } from "./tools/execution-tools.js";
import { registerTestDesignTools } from "./tools/test-design-tools.js";
import { registerRequirementsTools } from "./tools/requirements-tools.js";
import { registerUsabilityTools } from "./tools/usability-tools.js";
import { registerStateAnalysisTools } from "./tools/state-analysis-tools.js";
import { registerConsolidationTools } from "./tools/consolidation-tools.js";
import { registerBrowserAnalysisTools } from "./tools/browser-analysis-tools.js";
import { registerAccessibilityTools } from "./tools/accessibility-tools.js";
import { registerWalkthroughTools } from "./tools/walkthrough-tools.js";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { randomUUID } from "node:crypto";
import * as z from "zod/v4";

function createServer() {

    const server = new McpServer({
        name: "uxa-qa-agent",
        version: "0.1.0"
    });

    server.registerTool(
        "get_agent_info",
        {
            title: "Información del agente",
            description:
                "Devuelve la información y el estado actual del agente de pruebas de usabilidad y accesibilidad.",
            inputSchema: z.object({})
        },
        async () => {

            const result = {
                name: "UXA-QA Agent",
                version: "0.1.0",
                specialization: [
                    "Usabilidad",
                    "Accesibilidad"
                ],
                status: "INITIAL_PROTOTYPE",
                availableTools: [
                    "get_agent_info",
                    "open_walkthrough",
                    "perform_interaction",
                    "verify_walkthrough_goal",
                    "close_walkthrough",
                    "scan_accessibility",
                    "get_accessibility_finding_details",
                    "analyze_page",
                    "analyze_keyboard",
                    "scan_accessibility_states",
                    "consolidate_accessibility_findings",
                    "get_consolidated_finding_details",
                    "run_usability_tasks",
                    "analyze_error_recovery",
                    "calculate_usability_metrics",
                    "prepare_heuristic_review",
                    "validate_heuristic_review",
                    "prepare_requirements_analysis",
                    "validate_requirements_analysis",
                    "prepare_test_design",
                    "save_test_plan",
                    "get_test_plan",
                    "start_test_execution",
                    "execute_test_case",
                    "interact_planned_walkthrough",
                    "verify_planned_walkthrough",
                    "finish_planned_walkthrough",
                    "abort_planned_walkthrough",
                    "get_execution_status",
                    "finish_test_execution",
                    "analyze_execution_evidence",
                    "prepare_execution_heuristic_review",
                    "validate_execution_heuristic_review",
                    "prepare_defect_triage",
                    "validate_defect_triage",
                    "get_defect_triage",
                    "get_execution_defects",
                    "consolidate_execution_defects",
                    "get_execution_defects_auto",
                    "evaluate_execution_exit",
                    "verify_execution_closure",
                    "prepare_quality_analysis",
                    "submit_quality_analysis",
                    "generate_execution_reports",
                    "generate_comparative_reports"
                ],
                invocationId: randomUUID(),
                timestamp: new Date().toISOString()
            };

            console.error(
                "Herramienta get_agent_info ejecutada:",
                result.invocationId
            );

            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify(result, null, 2)
                    }
                ]
            };
        }
    );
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
    registerAutoDefectsTools(server);
    registerClosureTools(server);
    registerQualityAnalysisTools(server);
    registerReportingTools(server);
    registerComparativeTools(server);

    return server;
}

console.error("Iniciando servidor MCP de UXA-QA Agent...");

await serveStdio(createServer);
