import fs from 'fs';
import path from 'path';
import {makeTempDir,removeDir,runNodeCli} from './cli-test-utils';

const contract=require('../../services/book/readyBooks/pageTextContract.cjs');

const fixture=(body:string)=>`
  import assert from 'node:assert/strict';
  import {PDFDocument,StandardFonts} from '@cantoo/pdf-lib';
  import {mkdir,writeFile,readFile,rm,symlink} from 'node:fs/promises';
  import path from 'node:path';
  import {createHash} from 'node:crypto';
  import {stagePageText,pageTextRevision,acceptedReadingIndex} from './scripts/books/add-page-text.mjs';
  import {readReviewPlan} from './scripts/books/reviewed-page-text.mjs';
  import {editionRevision} from './services/book/readyBooks/editionRevision.cjs';
  const root=process.argv[1],cache=path.join(root,'cache'),output=path.join(root,'output');
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const base='https://metravel.by/travel-books/sample/r1.photo/';
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);
  const page=doc.addPage([300,300]);
  page.drawText('Title',{x:30,y:250,font,size:20});
  page.drawText('Near Anna-',{x:30,y:200,font,size:12});page.drawText('Maria street',{x:30,y:186,font,size:12});
  doc.addPage([300,300]);
  const files={'album-a5/read-body.pdf':Buffer.from(await doc.save()),'album-a5/preview-body-1.webp':Buffer.from('one'),'album-a5/preview-body-2.webp':Buffer.from('two')};
  await mkdir(path.join(cache,'sample/r1.photo/album-a5'),{recursive:true});await mkdir(output);
  for(const [name,bytes] of Object.entries(files))await writeFile(path.join(cache,'sample/r1.photo',name),bytes);
  const entry=name=>({uri:base+name,bytes:files[name].length,sha256:hash(files[name])});
  const pdf=entry('album-a5/read-body.pdf');
  const book={id:'sample',slug:'sample',revision:'r1.photo',coverUri:base+'album-a5/preview-body-1.webp',profiles:[{id:'album-a5'}],
    artifacts:[{...pdf,id:'album-a5.read.body',revision:'r1.photo',profileId:'album-a5',purpose:'read',component:'body',pageCount:2}],
    preview:[{revision:'r1.photo',profileId:'album-a5',component:'body',sourceSha256:pdf.sha256,pages:[1,2].map(number=>({number,...entry('album-a5/preview-body-'+number+'.webp')}))}]};
  const group=text=>({bookId:'sample',profileId:'album-a5',component:'body',sourceSha256:pdf.sha256,pageCount:2,sourceRevision:'r1.photo',contentLocale:'ru',
    pages:[{number:1,status:'verified',blocks:[{kind:'heading',level:1,text:'Title'},{kind:'paragraph',text}]},{number:2,status:'blank',visualBlank:true}]});
  const groups=[group('Near Anna-Maria street')];
  const stage=(change={})=>stagePageText({book,groups,codeHash:'code',cache,output,...change});
  ${body}
`;

const run=(body:string)=>{
  const dir=makeTempDir('page-text-revision-');
  try {
    const result=runNodeCli(['--input-type=module','-e',fixture(body),'--',dir],{},{cwd:process.cwd(),timeoutMs:20000});
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  } finally { removeDir(dir); }
};

describe('add-page-text',()=>{
  it('moves the accepted bytes to a new revision and binds the text to its exact reading PDF',()=>run(`
    const before=JSON.stringify(book),staged=await stage();
    assert.equal(JSON.stringify(book),before,'The accepted record is not mutated');
    assert.match(staged.revision,/^r1\\.photo\\.text\\.[a-f0-9]{12}$/);
    for(const [name,bytes] of Object.entries(files))assert.deepEqual(await readFile(path.join(output,'sample',staged.revision,name)),bytes);
    assert.equal(staged.artifacts[0].sha256,pdf.sha256);
    assert(!JSON.stringify(staged).includes('/r1.photo/'),'No link to the previous revision remains');
    const {textLayer}=staged.preview[0];
    assert.equal(textLayer.revision,staged.revision);assert.equal(textLayer.sourceSha256,pdf.sha256);
    const text=await readFile(path.join(output,textLayer.uri.replace('https://metravel.by/travel-books/','')));
    assert.equal(hash(text),textLayer.sha256);
    assert.deepEqual(JSON.parse(text).pages,groups[0].pages);
    assert.deepEqual(await stage(),staged,'Staging again is a no-op');
  `));

  it('refuses foreign text, changed cache bytes, invented words and editions with print guides',()=>run(`
    await assert.rejects(()=>stage({groups:[{...groups[0],sourceRevision:'r0'}]}),/another edition/);
    await assert.rejects(()=>stage({groups:[]}),/another edition/);
    await assert.rejects(()=>stage({groups:[group('Near Anna Maria street')]}),/differs from exact PDF text at page 1/);
    await assert.rejects(()=>stage({book:{...book,printGuidePages:[{}]}}),/print guides/);
    await writeFile(path.join(cache,'sample/r1.photo/album-a5/preview-body-2.webp'),'tampered');
    await assert.rejects(()=>stage({codeHash:'fresh'}),/Cached file differs/);
  `));

  it('never overwrites or follows a staged leaf and never drops published text silently',()=>run(`
    const staged=await stage(),file=uri=>path.join(output,uri.replace('https://metravel.by/travel-books/',''));
    const text=file(staged.preview[0].textLayer.uri),pdfFile=file(staged.artifacts[0].uri);
    await writeFile(text,'edited');
    await assert.rejects(()=>stage(),/Staged file differs/);assert.equal(await readFile(text,'utf8'),'edited');
    await rm(pdfFile);await symlink(path.join(cache,'sample/r1.photo/album-a5/read-body.pdf'),pdfFile);
    await assert.rejects(()=>stage(),/symlink/);
    const cover={...staged.preview[0],component:'cover'},published={...staged,preview:[staged.preview[0],cover]};
    const next=[{...groups[0],sourceRevision:staged.revision}];
    await rm(path.join(cache,'sample'),{recursive:true});await mkdir(path.join(cache,'sample',staged.revision,'album-a5'),{recursive:true});
    for(const [name,bytes] of Object.entries(files))await writeFile(path.join(cache,'sample',staged.revision,name),bytes);
    await assert.rejects(()=>stage({book:{...published,preview:published.preview.map(p=>({...p,pages:p===cover?[]:p.pages}))},groups:next}),/omits already published text: sample:album-a5:cover/);
  `));

  it('refuses to stage inside the publication cache',()=>{
    const dir=makeTempDir('page-text-cache-');
    try {
      fs.mkdirSync(path.join(dir,'.codex-temp/books-publication'),{recursive:true});
      for(const target of ['books-publication','books-publication/stage','../outside']){
        const result=runNodeCli([path.resolve(__dirname,'../../scripts/books/add-page-text.mjs'),'stage','plan.json','.codex-temp/'+target],{},{cwd:dir,timeoutMs:20000});
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('their own directory inside .codex-temp');
      }
    } finally { removeDir(dir); }
  });

  it('accepts a broken compound as printed or unbroken, and gives a corrected text its own revision',()=>run(`
    await stage({groups:[group('Near Anna- Maria street')]});
    const first=pageTextRevision(book,groups,'code');
    assert.equal(first,pageTextRevision(book,groups,'code'));
    assert.notEqual(first,pageTextRevision(book,[group('Near Anna- Maria street')],'code'));
    const next=pageTextRevision({...book,revision:first},groups,'code');
    assert.match(next,/^r1\\.photo\\.text\\.[a-f0-9]{12}$/);assert.notEqual(next,first);
    assert.deepEqual([first,next,'r1.photo','r1.text.short'].map(editionRevision),['r1.photo','r1.photo','r1.photo','r1.text.short'],'A text layer keeps the printed edition');
    const plan=path.join(root,'plan.json');await writeFile(plan,JSON.stringify({schemaVersion:1,groups}));
    assert.deepEqual(await readReviewPlan(plan,acceptedReadingIndex({books:[book]})),groups);
    await assert.rejects(()=>readReviewPlan(plan,acceptedReadingIndex({books:[{...book,revision:'r2'}]})),/does not match/);
  `));
});

it('keeps every tracked page text plan tied to the reading PDFs of a published revision',()=>{
  const root=path.resolve(__dirname,'../../data/travelBooks');
  const published=[path.join(root,'manifest.json'),...fs.readdirSync(path.join(root,'releases')).map(file=>path.join(root,'releases',file))]
    .flatMap(file=>JSON.parse(fs.readFileSync(file,'utf8')).books);
  const plans=fs.readdirSync(path.join(root,'page-text')).filter(file=>file.endsWith('.json'));
  expect(plans.length).toBeGreaterThan(0);
  for(const file of plans){
    const {groups}=contract.reviewedTextPlanSchema.parse(JSON.parse(fs.readFileSync(path.join(root,'page-text',file),'utf8')));
    for(const group of groups){
      const book=published.find(item=>item.id===group.bookId&&item.revision===group.sourceRevision);
      expect(book?.artifacts).toContainEqual(expect.objectContaining({purpose:'read',profileId:group.profileId,component:group.component,sha256:group.sourceSha256,pageCount:group.pageCount}));
    }
  }
});
