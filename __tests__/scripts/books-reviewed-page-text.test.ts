import {runNodeCli} from './cli-test-utils';

it('stages only exact reviewed synthetic PDF page text and same-page annotation, without OCR or automatic blanks',()=>{
  const result=runNodeCli(['--input-type=module','-e',`
    import {PDFDocument,StandardFonts,PDFName,PDFString} from '@cantoo/pdf-lib';
    import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
    import {tmpdir} from 'node:os';
    import path from 'node:path';
    import {createHash} from 'node:crypto';
    import {buildReviewedTextLayer,readReviewPlan,reviewedTextDigest} from './scripts/books/reviewed-page-text.mjs';
    import {publicationRevision} from './scripts/books/publish.mjs';
    const dir=mkdtempSync(path.join(tmpdir(),'reviewed-text-fixture-'));
    try{
      const pdf=await PDFDocument.create(), font=await pdf.embedFont(StandardFonts.Helvetica);
      const p1=pdf.addPage(), p2=pdf.addPage(), p3=pdf.addPage();
      p1.drawText('Example', {x:30,y:500,font,size:14});
      p1.drawText('Link',{x:30,y:480,font,size:12});
      const href='https://metravel.by/books/example';
      const link=pdf.context.register(pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[30,470,80,500],Border:[0,0,0],A:{S:'URI',URI:PDFString.of(href)}}));
      p1.node.set(PDFName.of('Annots'),pdf.context.obj([link]));
      const bytes=Buffer.from(await pdf.save()),file=path.join(dir,'source.pdf');
      writeFileSync(file,bytes);
      const group={bookId:'book',sourceRevision:'source-r1',profileId:'album-a5',component:'body',sourceSha256:createHash('sha256').update(bytes).digest('hex'),pageCount:3,contentLocale:'ru',pages:[
        {number:1,status:'verified',blocks:[{kind:'heading',level:1,text:'Example'},{kind:'link',text:'Link',href}]},{number:2,status:'blank',visualBlank:true},{number:3,status:'unavailable'}]};
      const index={books:[{bookId:'book',revision:'source-r1',profiles:[{profile:{id:'album-a5'},artifacts:[{purpose:'read',component:'body',sha256:group.sourceSha256,pageCount:3}]}]}]};
      const plan=path.join(dir,'plan.json');writeFileSync(plan,JSON.stringify({schemaVersion:1,groups:[group]}));
      const groups=await readReviewPlan(plan,index);
      const {deepStrictEqual}=await import('node:assert');deepStrictEqual(groups,[group]);
      const staged=buildReviewedTextLayer(groups[0],'published-r1',file);
      const checks=[];
      function rejected(change){try{buildReviewedTextLayer(change,'published-r1',file);return false;}catch{return true;}}
      const wrongText=structuredClone(group);wrongText.pages[0].blocks[0].text='Invented';checks.push(rejected(wrongText));
      const wrongLink=structuredClone(group);wrongLink.pages[0].blocks[1].href='https://metravel.by/books/other';checks.push(rejected(wrongLink));
      const wrongSha={...group,sourceSha256:'0'.repeat(64)};checks.push(rejected(wrongSha));
      const wrongBlank=structuredClone(group);wrongBlank.pages[0]={number:1,status:'blank',visualBlank:true};checks.push(rejected(wrongBlank));
      const mismatch={...index,books:[]};let planRejected=false;try{await readReviewPlan(plan,mismatch);}catch{planRejected=true;}checks.push(planRejected);
      checks.push((await readReviewPlan(undefined,index)).length===0);
      const source={revision:'source-r1',profiles:[{profile:{id:'album-a5'},artifacts:[],controls:[]}]};
      const inputs={editorial:{title:'book'},publisherHash:'publisher',rasterizerVersion:'poppler',encoderVersions:{}};
      checks.push(publicationRevision(source,inputs)!==publicationRevision(source,{...inputs,textDigest:reviewedTextDigest(groups)}));
      checks.push(reviewedTextDigest(groups)!==reviewedTextDigest([wrongLink]));
      console.log(JSON.stringify({checks,document:JSON.parse(staged.bytes),descriptor:staged.descriptor}));
    }finally{rmSync(dir,{recursive:true,force:true});}
  `],{},{cwd:process.cwd(),timeoutMs:15000});
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  const {checks,document,descriptor}=JSON.parse(result.stdout);
  expect(checks).toEqual(Array(8).fill(true));
  expect(document.pages.map((p:{status:string})=>p.status)).toEqual(['verified','blank','unavailable']);
  expect(descriptor.uri).toMatch(/read-body-text-v1\.[a-f0-9]{64}\.json$/);
});
