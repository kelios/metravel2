// The one way a locally staged catalogue becomes active: exact staged bytes → rights → saved manifest
// (`stage`), then the same manifest → every new file confirmed in storage → activation (`activate`).
import {createHash} from 'node:crypto';
import {lstat,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {build} from 'esbuild';
import {activatePublication} from './augment-publication.mjs';
import publicationFiles from './copy-publication.cjs';
import publicationRights from './publication-rights.cjs';
import storage from './storage.cjs';

const require=createRequire(import.meta.url);
const {collectAssets,checkContent}=publicationFiles;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

/** Compiles TypeScript schema modules for a CLI and returns their merged exports. */
export async function loadSchemas(temp,entryPoints){
  const directory=await mkdtemp(path.join(temp,'publication-schema-'));
  try{
    await build({entryPoints,outdir:directory,outExtension:{'.js':'.cjs'},bundle:true,platform:'node',format:'cjs',logLevel:'silent'});
    return Object.assign({},...Object.keys(entryPoints).map(name=>require(path.join(directory,name+'.cjs'))));
  }finally{await rm(directory,{recursive:true,force:true});}
}

/** A staged file is immutable: identical bytes are a no-op, different ones need a fresh directory. */
export async function writeStagedOnce(file,bytes){
  try{await writeFile(file,bytes,{flag:'wx'});}
  catch(error){
    if(error.code!=='EEXIST')throw error;
    if(!(await lstat(file)).isFile()||!(await readFile(file)).equals(Buffer.from(bytes)))throw new Error('Staged file differs; use a fresh staging directory: '+file,{cause:error});
  }
}

/**
 * `selected` are the new files of this change; `upload` is the optional manifest of exactly those files
 * for the operator. `saveManifest` lets a pipeline replace its earlier staged manifest.
 */
export async function commitStagedPublication({action,root,temp,source,currentBytes,manifest,selected,upload,saveManifest=writeStagedOnce,verify=assets=>storage.verifyAssets(assets,{})}){
  if(!['stage','activate'].includes(action))throw new Error('Unknown publication action: '+action);
  if(!selected.length)throw new Error('Nothing new to publish');
  const current=JSON.parse(currentBytes),assets=collectAssets([manifest]),priorAssets=collectAssets([current]);
  const covered=new Set([...priorAssets,...selected].map(asset=>asset.relative+':'+asset.sha256));
  const unchecked=assets.find(asset=>!covered.has(asset.relative+':'+asset.sha256));
  if(unchecked)throw new Error('New publication file is outside the checked set: '+unchecked.relative);
  for(const asset of selected){
    const bytes=await storage.readPublicationFile(source,asset);
    if(bytes.length!==asset.bytes||hash(bytes)!==asset.sha256)throw new Error('Staged checksum differs: '+asset.relative);
    checkContent(asset,bytes);
  }
  await publicationRights.assertFullPublicationRights({root,manifest,assets,source,prior:current,priorAssets});
  const file=path.join(source,'manifest.json'),payload=JSON.stringify(manifest,null,2)+'\n';
  if(action==='stage'){
    await saveManifest(file,payload);
    if(upload)await writeStagedOnce(path.join(source,'upload-manifest.json'),JSON.stringify(upload,null,2)+'\n');
    return file;
  }
  if(!(await lstat(file)).isFile()||await readFile(file,'utf8')!==payload)throw new Error('Publication changed since staging; stage and verify again');
  await verify(selected);
  await activatePublication({result:manifest,outputPath:source,cacheRoot:path.join(temp,'books-publication'),root,expectedManifestSha256:hash(currentBytes)});
  return file;
}
