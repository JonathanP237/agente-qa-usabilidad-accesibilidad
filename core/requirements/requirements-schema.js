import {WEB_VERSION,localUrl} from '../config/web-target.js';
import * as z from 'zod/v4';
import { RequirementSchema } from '../schemas/requirement.js';
import { Priority, ExecutionMode } from '../schemas/enums.js';
const text=(max=500)=>z.string().trim().min(1).max(max);
const uuid=z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const items=(max=5)=>z.array(text()).max(max);
const boundedRequirement=RequirementSchema.refine(r=>r.id.length<=40&&r.title.length<=200&&r.description.length<=2000&&r.sourceReference.length<=500,'Requisito supera los límites de tamaño');
export const RequirementsInputSchema=z.object({system:z.object({target:z.enum(['UXA_STORE','OTHER','WEB']),name:text(100),description:text(1000),versions:z.array(z.string().regex(WEB_VERSION)).max(2),devices:z.array(z.enum(['desktop','mobile'])).max(2),scope:text(1000),baseUrl:z.string().max(500).optional()}).strict().refine(s=>new Set(s.versions).size===s.versions.length&&new Set(s.devices).size===s.devices.length,'Alcance duplicado').refine(s=>s.target==='WEB' ? s.versions.length===1&&s.devices.length>0&&(()=>{try{return !!localUrl(s.baseUrl)}catch{return false}})() : s.baseUrl===undefined&&(s.target==='UXA_STORE' ? s.versions.length>0&&s.versions.every(v=>['1.0.0','1.0.1'].includes(v))&&s.devices.length>0 : s.versions.length===0&&s.devices.length===0),'Para otro sistema no seleccione versiones ni resoluciones del laboratorio'),requirements:z.array(boundedRequirement).min(1).max(15)}).strict();
const Link=z.object({criterionId:text(80),rationale:text(),mode:ExecutionMode,toolNames:z.array(text(80)).max(4),proposedMethod:text(),requiredEvidence:items().min(1),limitations:items().min(1)}).strict();
const Evaluation=z.object({requirementId:z.string().regex(/^REQ-\d{3,}$/),kind:z.enum(['FUNCTIONAL','NON_FUNCTIONAL','MIXED','UNKNOWN']),verifiability:z.enum(['VERIFIABLE','AMBIGUOUS','INCOMPLETE','UNKNOWN']),disposition:z.enum(['READY_FOR_DESIGN','NEEDS_CLARIFICATION','OUT_OF_SCOPE','NOT_EXECUTABLE']),rationale:text(),risk:text(),proposedPriority:Priority,acceptanceConditions:items(8),questions:items(),links:z.array(Link).max(8)}).strict();
export const RequirementsAnalysisSchema=z.object({packetInvocationId:uuid,evaluations:z.array(Evaluation).min(1).max(15)}).strict();
export const ValidateRequirementsInputSchema=z.object({packetInvocationId:uuid,analysis:RequirementsAnalysisSchema}).strict();

// Contrato de transporte MCP: tolera arreglos vacíos omitidos en estados específicos.
// El contrato interno y sus validaciones permanecen estrictos.
const McpEvaluation = Evaluation.extend({ questions: items().optional(), links: z.array(Link).max(8).optional() });
const McpRequirementsAnalysis = RequirementsAnalysisSchema.extend({
    evaluations: z.array(McpEvaluation).min(1).max(15)
});
export const ValidateRequirementsMcpInputSchema = ValidateRequirementsInputSchema.extend({
    analysis: McpRequirementsAnalysis
});

export function normalizeRequirementsMcpInput(input) {
    if (Array.isArray(input?.analysis?.evaluations)) {
        for (const e of input.analysis.evaluations) {
            if (e && Object.hasOwn(e, 'links') && e.links === undefined) {
                throw new Error('links explícitamente undefined no es válido');
            }
        }
    }
    const parsed = ValidateRequirementsMcpInputSchema.parse(input);
    const evaluations = parsed.analysis.evaluations.map(evaluation => {
        const normalized = { ...evaluation };
        if (evaluation.questions === undefined && evaluation.disposition === 'READY_FOR_DESIGN') {
            normalized.questions = [];
        }
        if (!Object.hasOwn(evaluation, 'links') && ['NOT_EXECUTABLE', 'OUT_OF_SCOPE'].includes(evaluation.disposition)) {
            normalized.links = [];
        }
        return normalized;
    });
    return ValidateRequirementsInputSchema.parse({
        ...parsed,
        analysis: { ...parsed.analysis, evaluations }
    });
}
