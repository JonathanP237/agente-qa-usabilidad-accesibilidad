import * as z from 'zod/v4';
import { ORACLE_IDS } from '../execution/oracle-catalog.js';
const uuid=z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const text=(max=500)=>z.string().trim().min(1).max(max);
const device=z.enum(['desktop','mobile']);
const version=z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/);
const reference={packetInvocationId:uuid,analysisInvocationId:uuid};
const link={requirementId:z.string().regex(/^REQ-\d{3,}$/).max(40),criterionId:text(80),device};
const WebStep=z.object({kind:z.enum(['action','check']),action:z.enum(['click','fill','select','press','type']).optional(),check:z.enum(['visible','hidden','countVisible','textContains','valueEquals','attributeEquals','focused']).optional(),selector:z.string().max(160).optional(),value:z.string().max(120).optional(),attribute:z.string().max(80).optional(),expected:z.union([z.string().max(200),z.number().int().min(0).max(100)]).optional()}).strict();
const WebTask=z.object({sequence:z.array(WebStep).min(2).max(48)}).strict();
const Case=z.object({...link,id:z.string().regex(/^(ACC|USA)-\d{3,}$/).max(40),tool:z.enum(['scan_accessibility','analyze_page','analyze_keyboard','open_walkthrough','scan_accessibility_states','run_usability_tasks','analyze_error_recovery']),operationId:text(40).nullable(),webTask:WebTask.optional(),oracleId:z.enum(ORACLE_IDS).optional(),title:text(200),objective:text(),preconditions:z.array(text()).max(8),steps:z.array(z.object({order:z.number().int().positive(),action:text(),expectedResult:text()}).strict()).min(1).max(12),expectedResult:text(),acceptanceIndices:z.array(z.number().int().min(0).max(7)).min(1).max(8),limitation:text()}).strict();
const Gap=z.object({...link,reason:text()}).strict();
export const PrepareTestDesignSchema=z.object({...reference,version}).strict();
export const SaveTestPlanSchema=z.object({...reference,proposal:z.object({version,analysisHash:z.string().regex(/^[a-f0-9]{64}$/),name:text(200),description:text(),objective:text(),cases:z.array(Case).min(1).max(80),gaps:z.array(Gap).max(240),exitCriteria:z.object({minimumExecutionRate:z.number().min(0).max(100),minimumPassRate:z.number().min(0).max(100),noOpenCriticalDefects:z.boolean(),mandatoryHighPriorityMustPass:z.boolean()}).strict()}).strict()}).strict();

// Contrato MCP: oracleId obligatorio, operationId opcional solo para individuales,
// y gaps omitido se normaliza a []. buildPlan exige cobertura completa.
const McpCase=Case.extend({oracleId:z.enum(ORACLE_IDS),operationId:text(40).nullable().optional()});
export const SaveTestPlanMcpSchema=SaveTestPlanSchema.extend({proposal:SaveTestPlanSchema.shape.proposal.extend({cases:z.array(McpCase).min(1).max(80),gaps:z.array(Gap).max(240).optional()})});
export function normalizeTestDesignMcpInput(input){
 if(input?.proposal&&Object.hasOwn(input.proposal,'gaps')&&input.proposal.gaps===undefined)throw new Error('gaps explícitamente undefined no es válido');
 const parsed=SaveTestPlanMcpSchema.parse(input);
 const singles=['scan_accessibility','analyze_page','analyze_keyboard','open_walkthrough'];
 return SaveTestPlanSchema.parse({...parsed,proposal:{...parsed.proposal,gaps:parsed.proposal.gaps??[],cases:parsed.proposal.cases.map(c=>c.operationId===undefined&&(singles.includes(c.tool)||c.webTask!==undefined)?{...c,operationId:null}:c)}});
}
