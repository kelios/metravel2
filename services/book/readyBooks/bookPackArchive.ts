import type {BookPackPlan} from './bookPackPlan';
import {readBoundedBookAsset} from './readBoundedBookAsset';
import {withBookGeneration} from './bookGenerationLease';

export async function buildBookPackArchive(plan:BookPackPlan,signal:AbortSignal,progress:(done:number,total:number)=>void):Promise<Blob>{
  return withBookGeneration(async()=>{
  const {default:JSZip}=await import('jszip');signal.throwIfAborted();
  const archive=new JSZip();
  for(const [index,entry] of plan.entries.entries()){
    const bytes=await readBoundedBookAsset(entry.file,signal);signal.throwIfAborted();
    archive.file(entry.name,bytes,{compression:'STORE'});progress(index+1,plan.entries.length);
  }
  // Already-compressed PDFs need no extra compression; cancellation cannot
  // interrupt JSZip's current STORE operation but stale data is never offered.
  const blob=await archive.generateAsync({type:'blob',compression:'STORE'});
  signal.throwIfAborted();return blob;
  });
}
