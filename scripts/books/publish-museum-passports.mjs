#!/usr/bin/env node
// Publish exact locally checked passport bytes through the existing immutable storage gate.
import {readFile,realpath} from 'node:fs/promises';
import path from 'node:path';
import publicationFiles from './copy-publication.cjs';
import {commitStagedPublication,loadSchemas} from './staged-publication.mjs';

const json=async file=>JSON.parse(await readFile(file,'utf8'));

async function main([action,sourcePath='.codex-temp/books-krakow-museums/stage',...rest]){
  if(!['stage','activate'].includes(action)||rest.length)throw new Error('Use publish-museum-passports.mjs stage|activate [staging-directory]');
  const root=await realpath('.'),temp=await realpath('.codex-temp'),source=await realpath(sourcePath);
  if(!source.startsWith(temp+path.sep))throw new Error('Museum passports must be staged in .codex-temp');
  const {publicationSchema,stagedMuseumPassportsSchema,museumPassportFiles}=await loadSchemas(temp,{publication:'services/book/readyBooks/publication.ts',staged:'data/travelBooks/schema/museumPassports.ts'});
  const currentBytes=await readFile('data/travelBooks/manifest.json'),current=JSON.parse(currentBytes);
  const {passports}=stagedMuseumPassportsSchema.parse(await json(path.join(source,'passports.json')));
  const report=await json(path.join(source,'validation.json'));
  if(report.schemaVersion!==1||!Array.isArray(report.passports)||report.passports.length!==passports.length)throw new Error('Validation must cover every staged museum passport');
  for(const passport of passports){
    const proofs=report.passports.filter(proof=>proof.id===passport.id&&proof.revision===passport.revision);
    const proof=proofs[0];
    if(proofs.length!==1||proof.digitalPass!==true||['logicalPageCount','bookletPageCount','stickersPageCount'].some(key=>proof[key]!==passport[key])||Object.keys(museumPassportFiles).some(key=>proof.assets?.[key]!==passport[key].sha256))throw new Error('Museum passport validation differs from the exact files: '+passport.slug);
  }
  const ids=new Set(passports.map(passport=>passport.id));
  const manifest={...current,museumPassports:[...(current.museumPassports??[]).filter(passport=>!ids.has(passport.id)),...passports]};
  publicationSchema.parse(manifest);
  const selected=publicationFiles.collectAssets([manifest]).filter(asset=>asset.kind==='museum-passport'&&ids.has(asset.bookId));
  // The operator uploads exactly these editions, not every older catalogue object.
  const file=await commitStagedPublication({action,root,temp,source,currentBytes,manifest,selected,
    upload:{schemaVersion:1,releaseId:'travel-books-v1',books:[],museumPassports:passports}});
  console.log(JSON.stringify({action,file,passports:passports.map(passport=>passport.slug),assets:selected.length}));
}

main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
