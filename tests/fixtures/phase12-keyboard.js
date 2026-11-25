import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
export function keyboardReport(args,{before='0',after='1',reachability='REACHED',activationStatus='PASSED',stopReason='TARGET_REACHED'}={}) {
    const targetUrl=`http://127.0.0.1:3000/${args.version==='1.0.0'?'v1':'v2'}/`;
    const operations={forward:{status:'OBSERVED'},backward:{status:'OBSERVED'}},results={};
    for(const [name,key] of [['enter','Enter'],['space','Space']]){
        const raw={activationKey:key,reachability,activationStatus,before,after,expectedAfter:'1',targetSelector:'[data-add="keyboard"]',observableSelector:'#cart-count',navigation:{stopReason,targetReached:reachability==='REACHED'}};
        operations[name]={status:'OBSERVED',activationKey:key,reachability,activationStatus,before,after,expectedAfter:'1',stopReason};
        results[name]={status:'OBSERVED',result:{analysis:raw}};
    }
    return {type:'KEYBOARD_ANALYSIS',source:'MCP_TOOL',invocationId:randomUUID(),...args,targetUrl,scenarioId:'INITIAL',status:'ANALYZED',analysisAttempted:true,startedAt:new Date().toISOString(),finishedAt:new Date().toISOString(),summary:{plannedOperations:4,completedOperations:4,errorOperations:0,operations},results};
}
export async function fakeKeyboard(root,args,opts){
    const report=keyboardReport(args,opts),dir=join(root,'mcp-keyboard-analysis',report.invocationId),reportPath=join(dir,'keyboard-analysis.json');
    await mkdir(dir,{recursive:true});await writeFile(reportPath,JSON.stringify(report));return {...report,reportPath};
}
