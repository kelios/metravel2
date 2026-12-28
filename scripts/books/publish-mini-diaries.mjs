#!/usr/bin/env node
// Validate the locally built pilots, then activate only after immutable S3 verification.
import {lstat,mkdtemp,readFile,realpath,rename,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import publicationFiles from './copy-publication.cjs';
import {commitStagedPublication,loadSchemas} from './staged-publication.mjs';

const defaultSource = '.codex-temp/books-mini-diaries/publication';
const json = async file => JSON.parse(await readFile(file,'utf8'));

async function saveStagedManifest(file,payload) {
  try {
    if (!(await lstat(file)).isFile()) throw new Error('Staged manifest must be a regular file');
    if (await readFile(file,'utf8')===payload) return;
  } catch(error) {
    if (error.code!=='ENOENT') throw error;
  }
  const directory=await mkdtemp(path.join(path.dirname(file),'.manifest-'));
  try {
    const pending=path.join(directory,'manifest.json');
    await writeFile(pending,payload,{flag:'wx'});
    await rename(pending,file);
  } finally {
    await rm(directory,{recursive:true,force:true});
  }
}

async function main([action, sourcePath=defaultSource, ...rest]) {
  if (!['stage','activate'].includes(action) || rest.length) {
    throw new Error('Use publish-mini-diaries.mjs stage|activate [staging-directory]');
  }
  const root = await realpath('.');
  const temp = await realpath('.codex-temp');
  const source = await realpath(sourcePath);
  if (!source.startsWith(temp+path.sep)) throw new Error('Mini diaries must be staged in .codex-temp');
  const {publicationSchema,stagedMiniDiariesSchema} = await loadSchemas(temp,{publication:'services/book/readyBooks/publication.ts',staged:'data/travelBooks/schema/miniDiaries.ts'});
  const currentBytes = await readFile('data/travelBooks/manifest.json');
  const current = JSON.parse(currentBytes);
  const {diaries} = stagedMiniDiariesSchema.parse(await json(path.join(source,'mini-diaries.json')));
  const report = await json(path.join(source,'validation.json'));
  if (report.schemaVersion !== 1 || !Array.isArray(report.diaries) || report.diaries.length !== diaries.length) {
    throw new Error('Mini diary validation report must cover every staged diary');
  }
  for (const diary of diaries) {
    const proof = report.diaries.find(entry => entry.id===diary.id && entry.revision===diary.revision);
    if (proof?.digitalPass!==true || proof.pageCount!==diary.pageCount || proof.pdfSha256!==diary.pdf.sha256 ||
      proof.coverSha256!==diary.cover.sha256 || proof.previewSha256!==diary.preview.sha256) {
      throw new Error('Mini diary validation differs from its PDF and previews: '+diary.slug);
    }
  }
  const ids = new Set(diaries.map(diary => diary.id));
  const miniDiaries = [...(current.miniDiaries??[]).filter(diary=>!ids.has(diary.id)),...diaries];
  const manifest = {...current,miniDiaries};
  publicationSchema.parse(manifest);
  const selected = publicationFiles.collectAssets([manifest]).filter(asset => asset.kind==='mini-diary' && ids.has(asset.bookId));
  const file = await commitStagedPublication({action,root,temp,source,currentBytes,manifest,selected,saveManifest:saveStagedManifest});
  console.log(JSON.stringify({action,file,diaries:diaries.map(diary=>diary.slug),assets:selected.length}));
}

main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
