#!/usr/bin/env node
// Add a reviewed page text layer to an accepted edition without re-rendering it: the new revision
// carries byte-identical PDFs, previews and cover resources plus the text files (#5336).
import {createHash} from 'node:crypto';
import {constants,copyFile,readFile,realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {stageBookMetadata} from './catalog-metadata.mjs';
import publicationFiles from './copy-publication.cjs';
import edition from '../../services/book/readyBooks/editionRevision.cjs';
import {readReviewPlan,reviewedTextDigest,buildReviewedTextLayer} from './reviewed-page-text.mjs';
import {commitStagedPublication,loadSchemas,writeStagedOnce} from './staged-publication.mjs';
import storage from './storage.cjs';

const {collectAssets,ensureDirectory,publicationAssetLocation}=publicationFiles;
const {editionRevision}=edition;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const textCode=['./reviewed-page-text.mjs','../../services/book/readyBooks/pageTextContract.cjs'];

/** The reading PDFs of the active publication, in the shape the review plan is checked against. */
export function acceptedReadingIndex(manifest){
  return {books:manifest.books.map(book=>({bookId:book.id,revision:book.revision,
    profiles:book.profiles.map(profile=>({profile:{id:profile.id},artifacts:book.artifacts.filter(a=>a.profileId===profile.id)}))}))};
}

/** Identical input gives the same revision; a corrected text always gives another one. */
export function pageTextRevision(book,groups,codeHash){
  return `${editionRevision(book.revision)}.text.${hash(JSON.stringify({revision:book.revision,textDigest:reviewedTextDigest(groups),codeHash})).slice(0,12)}`;
}

/** Copies the accepted files under the new revision and attaches the reviewed text of its exact PDFs. */
export async function stagePageText({book:accepted,groups,codeHash,cache,output}){
  // Their HTML prints and links its own revision, so those bytes cannot move to another one.
  if(accepted.printGuidePages?.length)throw new Error('An edition with print guides needs augment-publication.mjs: '+accepted.id);
  if(!groups.length||groups.some(g=>g.bookId!==accepted.id||g.sourceRevision!==accepted.revision))throw new Error('Reviewed text belongs to another edition: '+accepted.id);
  const revision=pageTextRevision(accepted,groups,codeHash),book=structuredClone(accepted);
  const move=uri=>{
    const moved=uri.replace(`/${accepted.id}/${accepted.revision}/`,`/${accepted.id}/${revision}/`);
    if(moved===uri)throw new Error('Resource belongs to another revision: '+uri);
    return moved;
  };
  const cover=book.coverPersonalization,previewPages=book.preview.flatMap(group=>group.pages);
  for(const entry of [...book.artifacts,...previewPages,...(cover?[cover.font,cover.font.license,...cover.templates]:[])]){
    const preview=previewPages.includes(entry);
    const from=publicationAssetLocation(entry.uri,preview?accepted:undefined).relative;
    const bytes=await storage.readPublicationFile(cache,{relative:from});
    if(bytes.length!==entry.bytes||hash(bytes)!==entry.sha256)throw new Error('Cached file differs from the accepted publication: '+from);
    entry.uri=move(entry.uri);
    const to=publicationAssetLocation(entry.uri,preview?{...book,revision}:undefined).relative;
    await ensureDirectory(output,path.dirname(to));
    try{await copyFile(path.join(cache,from),path.join(output,to),constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE);}
    catch(error){if(error.code!=='EEXIST')throw error;}
    if(hash(await storage.readPublicationFile(output,{relative:to}))!==entry.sha256)throw new Error('Staged file differs from the accepted publication: '+to);
  }
  book.revision=revision;
  if(book.coverUri)book.coverUri=move(book.coverUri);
  for(const artifact of book.artifacts)artifact.revision=revision;
  for(const group of book.preview){
    group.revision=revision;
    delete group.textLayer;
    const review=groups.find(g=>g.profileId===group.profileId&&g.component===group.component);
    if(!review){
      // The previous layer names the previous revision, so it cannot be carried over; dropping it must not be silent.
      if(accepted.preview.some(p=>p.profileId===group.profileId&&p.component===group.component&&p.textLayer))throw new Error('Review plan omits already published text: '+[accepted.id,group.profileId,group.component].join(':'));
      continue;
    }
    const reading=book.artifacts.find(a=>a.purpose==='read'&&a.profileId===group.profileId&&a.component===group.component);
    const layer=buildReviewedTextLayer(review,revision,path.join(output,publicationAssetLocation(reading.uri).relative));
    await writeStagedOnce(path.join(output,accepted.id,revision,layer.filename),layer.bytes);
    group.textLayer=layer.descriptor;
  }
  return book;
}

async function main([action,planPath,outputPath,...rest]){
  if(!['stage','activate'].includes(action)||!planPath||!outputPath||rest.length)throw new Error('Use add-page-text.mjs stage|activate REVIEW_PLAN STAGING_DIRECTORY');
  const root=await realpath('.'),temp=await realpath('.codex-temp'),cache=await realpath(path.join(temp,'books-publication'));
  // Accepts both `.codex-temp/x` of this checkout and its resolved canonical location.
  const target=path.resolve(outputPath),local=path.resolve('.codex-temp');
  const relative=[local,temp].map(base=>path.relative(base,target)).find(value=>value&&!value.startsWith('..')&&!path.isAbsolute(value));
  const output=relative&&await realpath(await ensureDirectory(temp,relative));
  if(!output||output===cache||output.startsWith(cache+path.sep))throw new Error('Text layers must be staged in their own directory inside .codex-temp');
  const {publicationSchema}=await loadSchemas(temp,{publication:'services/book/readyBooks/publication.ts'});
  const currentBytes=await readFile('data/travelBooks/manifest.json'),current=JSON.parse(currentBytes);
  publicationSchema.parse(current);
  const groups=await readReviewPlan(planPath,acceptedReadingIndex(current));
  const ids=new Set(groups.map(g=>g.bookId));
  const codeHash=hash(Buffer.concat(await Promise.all(textCode.map(file=>readFile(fileURLToPath(new URL(file,import.meta.url)))))));
  const changed=new Map();
  for(const book of current.books)if(ids.has(book.id))changed.set(book.id,await stagePageText({book,groups:groups.filter(g=>g.bookId===book.id),codeHash,cache,output}));
  const {bookMetadata}=await stageBookMetadata({books:[...changed.values()]},output);
  const manifest={...current,books:current.books.map(book=>changed.get(book.id)??book),
    bookMetadata:current.bookMetadata.map(asset=>bookMetadata.find(next=>next.bookId===asset.bookId)??asset)};
  publicationSchema.parse(manifest);
  // The operator uploads exactly the new revisions, not the whole catalogue.
  const upload={schemaVersion:1,releaseId:current.releaseId,books:[...changed.values()],bookMetadata};
  const selected=collectAssets([upload]);
  await commitStagedPublication({action,root,temp,source:output,currentBytes,manifest,selected,upload});
  console.log(JSON.stringify({action,output,assets:selected.length,bytes:selected.reduce((sum,asset)=>sum+asset.bytes,0),revisions:[...changed.values()].map(({id,revision})=>({id,revision}))}));
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
