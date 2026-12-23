import type {PublishedArtifact,PublishedBook} from './publication';
import {bookArtifactFilename} from './artifactFilename';
export type BookPackMode='home-rings'|'print-shop';
const MAX_BOOK_PACK_BYTES=64*1024*1024;
export function bookPackPlan(book:PublishedBook,profileId:string,mode:BookPackMode){
  const files=book.artifacts.filter(a=>a.profileId===profileId&&a.revision===book.revision);
  const body=files.find(a=>a.purpose===mode&&a.component==='body');
  const cover=files.find(a=>a.purpose===mode&&a.component==='cover');
  const instruction=files.find(a=>a.purpose==='instructions'&&a.component==='instructions');
  if(!body||!cover||!instruction)return null;
  const selected:PublishedArtifact[]=[body,cover,instruction];
  if(selected.some(file=>!Number.isSafeInteger(file.bytes)||file.bytes<1))return null;
  const bytes=selected.reduce((sum,file)=>sum+file.bytes,0);
  if(bytes>MAX_BOOK_PACK_BYTES)return null;
  const entries=selected.map(file=>({file,name:bookArtifactFilename(book,file).split('').map(char=>char==='\\'||char==='/'||char.charCodeAt(0)<32?'-':char).join('')}));
  if(new Set(entries.map(entry=>entry.name)).size!==entries.length)return null;
  return {entries,bytes,filename:`${book.slug}-${book.revision}-${profileId}-${mode}.zip`};
}
export type BookPackPlan=NonNullable<ReturnType<typeof bookPackPlan>>;
