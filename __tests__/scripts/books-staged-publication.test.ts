import {makeTempDir,removeDir,runNodeCli} from './cli-test-utils';

// The order «staged bytes → rights → storage → activation» is one contract for every publisher.
const fixture=(body:string)=>`
  import assert from 'node:assert/strict';
  import {mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
  import path from 'node:path';
  import {createHash} from 'node:crypto';
  import {commitStagedPublication,writeStagedOnce} from './scripts/books/staged-publication.mjs';
  import publicationFiles from './scripts/books/copy-publication.cjs';
  const root=await realpath(process.argv[1]),temp=path.join(root,'.codex-temp'),source=path.join(temp,'stage'),cache=path.join(temp,'books-publication');
  const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
  const pdf=Buffer.from('%PDF-1.7 staged fixture'),evidence='Fixture authorship';
  const book={id:'new',slug:'new',title:'New',country:'PL',revision:'r1',stops:[{sourceTravelId:1,pointId:2}],artifacts:[{uri:'https://metravel.by/travel-books/new/r1/read-body.pdf',bytes:pdf.length,sha256:digest(pdf)}],preview:[]};
  const base={schemaVersion:1,releaseId:'travel-books-v1'},prior={...base,books:[]},manifest={...base,books:[book]};
  await mkdir(path.join(source,'new/r1'),{recursive:true});await mkdir(cache,{recursive:true});await mkdir(path.join(root,'data/travelBooks/releases'),{recursive:true});
  await writeFile(path.join(root,'package.json'),'{}');await writeFile(path.join(root,'evidence.txt'),evidence);
  const active=path.join(root,'data/travelBooks/manifest.json'),currentBytes=Buffer.from(JSON.stringify(prior));
  await writeFile(active,currentBytes);await writeFile(path.join(root,'data/travelBooks/related.json'),'[]');
  await writeFile(path.join(source,'new/r1/read-body.pdf'),pdf);
  await writeFile(path.join(source,'new/r1/rights.json'),JSON.stringify({schemaVersion:1,bookId:'new',revision:'r1',
    artifacts:[{id:'read-body.pdf',sha256:digest(pdf),materialIds:['manuscript']}],
    materials:[{id:'manuscript',kind:'text',basis:'original',rightsHolder:'Fixture author',source:'evidence.txt',evidencePath:'evidence.txt',evidenceSha256:digest(evidence),permissions:['digital-distribution','print'],royaltyStatus:'none',attribution:{required:false}}]}));
  const selected=publicationFiles.collectAssets([manifest]),checked=[];
  const run=(action,change={})=>commitStagedPublication({action,root,temp,source,currentBytes,manifest,selected,upload:manifest,verify:async assets=>{checked.push(assets.length);},...change});
  const unchanged=async()=>assert.deepEqual(await readFile(active),currentBytes,'The active catalogue must stay untouched');
  ${body}
`;

const run=(body:string)=>{
  const dir=makeTempDir('staged-publication-');
  try {
    const result=runNodeCli(['--input-type=module','-e',fixture(body),'--',dir],{},{cwd:process.cwd(),timeoutMs:20000});
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  } finally { removeDir(dir); }
};

it('activates only the staged manifest whose new files storage has confirmed',()=>run(`
  await assert.rejects(()=>run('activate'),{code:'ENOENT'});await unchanged();
  await run('stage');await unchanged();assert.deepEqual(checked,[],'Staging needs no storage');
  assert.deepEqual(JSON.parse(await readFile(path.join(source,'upload-manifest.json'))),manifest);
  await assert.rejects(()=>run('activate',{verify:async()=>{throw new Error('Book storage lacks new/r1/read-body.pdf');}}),/storage lacks/);
  await unchanged();
  await run('activate');
  assert.deepEqual(checked,[1]);assert.deepEqual(JSON.parse(await readFile(active)),manifest);
`));

it('refuses edited staging, changed bytes, missing rights and an empty change before storage is asked',()=>run(`
  await run('stage');
  await assert.rejects(()=>run('activate',{manifest:{...manifest,books:[{...book,title:'Other'}]}}),/changed since staging/);
  await assert.rejects(()=>run('stage',{manifest:{...manifest,books:[{...book,title:'Other'}]}}),/fresh staging directory/);
  await assert.rejects(()=>run('stage',{selected:[]}),/Nothing new/);
  await assert.rejects(()=>run('stage',{selected:[{...selected[0],relative:'new/r1/other.pdf'}]}),/outside the checked set: new.r1.read-body.pdf/);
  await assert.rejects(()=>run('publish'),/Unknown publication action/);
  await writeStagedOnce(path.join(source,'manifest.json'),JSON.stringify(manifest,null,2)+'\\n');
  const rights=path.join(source,'new/r1/rights.json'),proof=await readFile(rights);
  await writeFile(rights,JSON.stringify({...JSON.parse(proof),materials:[]}));
  await assert.rejects(()=>run('activate'),/rights materials/);
  await writeFile(rights,proof);await writeFile(path.join(source,'new/r1/read-body.pdf'),Buffer.from('%PDF-1.7 tampered fixtur'));
  await assert.rejects(()=>run('activate'),/Staged checksum differs/);
  assert.deepEqual(checked,[]);await unchanged();
`));
