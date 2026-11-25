import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {createClosureService} from '../core/closure/closure-service.js';
async function main(){
 const executionId=process.argv[2];if(!executionId||!stdin.isTTY||!stdout.isTTY)throw new Error('Uso en terminal interactiva: pnpm close:execution <executionId>');
 const service=createClosureService(),evaluation=await service.evaluate({executionId});console.log(JSON.stringify(evaluation,null,2));
 if(evaluation.sealed||!evaluation.closureEligible)throw new Error('Corrida sellada o cierre bloqueado');
 const rl=createInterface({input:stdin,output:stdout});try{
  const reviewer=(await rl.question('Responsable humano: ')).trim(),reason=(await rl.question('Justificación del cierre documental: ')).trim();
  if(!reviewer||!reason)throw new Error('Responsable y justificación requeridos');
  const met=evaluation.criteriaStatus==='MET',phrase=met?'SELLAR EJECUCION':'SELLAR SIN LIBERAR';
  if(!met)console.log('ADVERTENCIA: los criterios no se satisfacen o no se pueden determinar. Los defectos y resultados permanecen intactos.');
  if((await rl.question(`Escriba ${phrase} para confirmar: `)).trim()!==phrase){console.log('Cancelado; sin sello');return;}
  console.log(JSON.stringify(await service.seal({executionId,evaluationHash:evaluation.evaluationHash,reviewer,reason,acknowledgement:met?'CLOSE_RECORD':'CLOSE_RECORD_WITH_UNMET_CRITERIA'}),null,2));
 }finally{rl.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
