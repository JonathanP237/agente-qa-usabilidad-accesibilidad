import { createInterface } from 'node:readline/promises';
import { stdin,stdout } from 'node:process';
import { createDefectTriageService } from '../core/defects/triage-service.js';
async function main(){
 const executionId=process.argv[2];
 if(!executionId||!stdin.isTTY||!stdout.isTTY)throw new Error('Uso en terminal interactiva: pnpm review:triage <executionId>');
 const service=createDefectTriageService(),current=await service.get({executionId});
 if(current.status!=='PENDING_HUMAN_REVIEW')throw new Error(`No hay propuesta pendiente: ${current.status}`);
 const packet=await service.prepare({executionId});
 if(packet.packetHash!==current.packetHash)throw new Error('Paquete cambió');
 console.log(JSON.stringify({packet,proposal:current.proposal,proposalHash:current.proposalHash},null,2));
 const rl=createInterface({input:stdin,output:stdout});
 try{
  const reviewer=(await rl.question('Responsable humano: ')).trim();
  if(!reviewer)throw new Error('Responsable requerido');
  const decisions=[];
  for(const p of current.proposal.proposals){
   console.log(JSON.stringify(p,null,2));
   const decision=(await rl.question(`${p.proposalId}: CONFIRMED / REJECTED / DEFERRED: `)).trim();
   if(!['CONFIRMED','REJECTED','DEFERRED'].includes(decision))throw new Error('Decisión inválida; no se guardó revisión');
   const reason=(await rl.question('Justificación: ')).trim();
   if(!reason)throw new Error('Justificación requerida');
   decisions.push({proposalId:p.proposalId,decision,reason});
  }
  console.log(JSON.stringify(decisions,null,2));
  if((await rl.question(`Hash de propuesta: ${current.proposalHash}\nEscriba CONFIRMAR TRIAGE para registrar decisiones: `)).trim()!=='CONFIRMAR TRIAGE'){console.log('Cancelado; no se guardó revisión');return;}
  console.log(JSON.stringify(await service.approve({executionId,proposalHash:current.proposalHash,packetHash:current.packetHash,decisions,reviewer}),null,2));
 }finally{rl.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
