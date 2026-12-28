// Only explicit review plans may create a text layer. No OCR and no public page text discovery.
import {createHash} from 'node:crypto';
import {open} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import contract from '../../services/book/readyBooks/pageTextContract.cjs';
const {MAX_PLAN_BYTES,MAX_TEXT_BYTES,reviewedTextPlanSchema,textLayerDocumentSchema,textLayerDescriptorSchema,textLayerUri}=contract;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const normalize=text=>text.normalize('NFC').replace(/\s+/gu,' ').trim();
// A printed compound split after its own hyphen or en dash («Шклярской-⏎Порембой», «1354–⏎1370») may be
// supplied unbroken. Nothing else is repaired: the same characters must come from this exact page.
const unbroken=text=>text.replace(/(?<=[\p{L}\p{N}][-–])\r?\n\s*(?=[\p{L}\p{N}])/gu,'');
const groupKey=g=>[g.bookId,g.profileId,g.component].join(':');
export async function readReviewPlan(file,index){
  if(!file)return [];
  const handle=await open(file,'r');
  let bytes;
  try {
    const stat=await handle.stat();
    if(!stat.isFile()||stat.size<1||stat.size>MAX_PLAN_BYTES)throw new Error('Reviewed text plan exceeds input bound');
    const buffer=Buffer.alloc(stat.size+1);
    const {bytesRead}=await handle.read(buffer,0,buffer.length,0);
    if(bytesRead!==stat.size)throw new Error('Reviewed text plan changed while reading');
    bytes=buffer.subarray(0,bytesRead);
  } finally {await handle.close();}
  const {groups}=reviewedTextPlanSchema.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
  for(const g of groups){
    const matches=index.books.filter(b=>b.bookId===g.bookId&&b.revision===g.sourceRevision).flatMap(b=>b.profiles.filter(p=>p.profile.id===g.profileId)).flatMap(p=>p.artifacts.filter(a=>a.purpose==='read'&&a.component===g.component&&a.sha256===g.sourceSha256&&a.pageCount===g.pageCount));
    if(matches.length!==1)throw new Error('Reviewed text plan does not match the accepted reading PDF: '+groupKey(g));
  }
  return groups.sort((a,b)=>groupKey(a)<groupKey(b)?-1:groupKey(a)>groupKey(b)?1:0);
}
export function reviewedTextDigest(groups){
  return groups.length?hash(JSON.stringify(groups)):undefined;
}
function tool(command,args){
  const result=spawnSync(command,args,{encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024});
  if(result.error||result.status!==0)throw new Error('Unable to verify reviewed PDF evidence with '+command);
  return result.stdout;
}
export function buildReviewedTextLayer(group,revision,file){
  // Printed text must match extraction from this exact accepted PDF. Empty extraction is never proof of blankness.
  // Active links additionally need the same actual page annotation URI (not a guessed QR destination).
  if(hash(readFileSync(file))!==group.sourceSha256)throw new Error('Reviewed text PDF checksum differs');
  const doc=textLayerDocumentSchema.parse({schemaVersion:1,bookId:group.bookId,revision,profileId:group.profileId,component:group.component,sourceSha256:group.sourceSha256,pageCount:group.pageCount,contentLocale:group.contentLocale,pages:group.pages});
  const bytes=Buffer.from(JSON.stringify(doc)+'\n');
  if(bytes.length>MAX_TEXT_BYTES)throw new Error('Reviewed page text exceeds output bound');
  const links=doc.pages.some(p=>p.status==='verified'&&p.blocks.some(b=>b.kind==='link'))?tool('pdfinfo',['-url',file]):'';
  const pageLinks=new Set();
  for(const line of links.split(/\r?\n/)){
    const match=line.match(/^\s*(\d+)\s+Annotation\s+(\S+)\s*$/);
    if(match)pageLinks.add(match[1]+':'+match[2]);
  }
  for(const page of doc.pages){
    if(page.status==='unavailable')continue;
    const printed=tool('pdftotext',['-layout','-enc','UTF-8','-f',String(page.number),'-l',String(page.number),file,'-']);
    const supplied=page.status==='blank'?'':normalize(page.blocks.map(b=>b.text).join(' '));
    if(normalize(printed)!==supplied&&normalize(unbroken(printed))!==supplied)throw new Error('Reviewed page differs from exact PDF text at page '+page.number);
    if(page.status==='verified')for(const block of page.blocks)if(block.kind==='link'&&!pageLinks.has(page.number+':'+block.href))throw new Error('Reviewed link lacks an exact same-page PDF annotation');
  }
  const sha256=hash(bytes);
  const fields={schemaVersion:1,kind:'page-text-layer',bookId:doc.bookId,revision,profileId:doc.profileId,component:doc.component,sourceSha256:doc.sourceSha256,pageCount:doc.pageCount,mime:'application/json',bytes:bytes.length,sha256};
  const descriptor=textLayerDescriptorSchema.parse({...fields,uri:textLayerUri(fields)});
  return {bytes,descriptor,filename:`${doc.profileId}/read-${doc.component}-text-v1.${sha256}.json`};
}
