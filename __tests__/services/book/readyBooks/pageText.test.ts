import {createHash} from 'node:crypto';
import {publishedFixture} from './publicationFixtures';
import {publishedBookSchema} from '@/services/book/readyBooks/publication';
import {textLayerUri,textLayerDescriptorSchema,validateTextLayerDocument,MAX_TEXT_BYTES,type PageTextDocument,type PageTextDescriptor} from '@/services/book/readyBooks/pageTextContract.cjs';
const {collectAssets,checkContent}=require('../../../../scripts/books/copy-publication.cjs');
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
function fixture(){
  const book=publishedFixture();
  const base='https://metravel.by/travel-books/'+book.id+'/'+book.revision+'/';
  for(const a of book.artifacts)a.uri=base+a.id+'.pdf';
  for(const p of book.preview.flatMap(g=>g.pages))p.uri=base+p.uri.split('/').pop()!.replace(/\.png$/,'.webp');
  book.coverUri=book.preview[0].pages[0].uri;
  const group=book.preview.find(p=>p.component==='cover')!;
  const doc:PageTextDocument={schemaVersion:1,bookId:book.id,revision:book.revision,profileId:group.profileId,component:group.component,sourceSha256:group.sourceSha256,pageCount:4,contentLocale:'ru',pages:[
    {number:1,status:'verified',blocks:[{kind:'heading',level:1,text:'Example'},{kind:'link',text:'Link',href:'https://metravel.by/books/example'}]},
    {number:2,status:'blank',visualBlank:true},{number:3,status:'unavailable'},{number:4,status:'verified',blocks:[{kind:'paragraph',text:'End'}]},
  ]};
  const bytes=Buffer.from(JSON.stringify(doc)+'\n');
  const raw={schemaVersion:1 as const,kind:'page-text-layer' as const,mime:'application/json' as const,bookId:doc.bookId,revision:doc.revision,profileId:doc.profileId,component:doc.component,sourceSha256:doc.sourceSha256,pageCount:doc.pageCount,bytes:bytes.length,sha256:hash(bytes)};
  const descriptor:PageTextDescriptor={...raw,uri:textLayerUri(raw)};
  group.textLayer=descriptor;
  return {book,group,doc,descriptor,bytes};
}
describe('reviewed optional text layer',()=>{
  it('accepts legacy metadata and enumerates exactly a declared text layer in immutable storage',()=>{
    expect(publishedBookSchema.safeParse(publishedFixture()).success).toBe(true);
    const {book,descriptor,bytes,doc}=fixture();
    expect(publishedBookSchema.safeParse(book).success).toBe(true);
    const assets=collectAssets([{schemaVersion:1,releaseId:'travel-books-v1',books:[book]}]);
    const text=assets.filter((a:{kind:string})=>a.kind==='book-page-text');
    expect(text).toHaveLength(1);
    expect(text[0].uri).toBe(descriptor.uri);
    expect(()=>checkContent(text[0],bytes)).not.toThrow();
    expect(validateTextLayerDocument(descriptor,doc)).toEqual(doc);
    expect(()=>checkContent(text[0],Buffer.from('{}'))).toThrow();
  });
  it.each(['bookId','revision','profileId','component','sourceSha256','pageCount'] as const)('rejects mismatched %s in manifest, storage and JSON',key=>{
    const {book,group,descriptor,doc}=fixture();
    const wrong={bookId:'wrong-book',revision:'wrong-rev',profileId:descriptor.profileId==='album-a5'?'pocket-150x100':'album-a5',component:'body',sourceSha256:'0'.repeat(64),pageCount:5}[key];
    const changed={...descriptor,[key]:wrong};
    group.textLayer={...changed,uri:textLayerUri(changed as PageTextDescriptor)} as PageTextDescriptor;
    expect(publishedBookSchema.safeParse(book).success).toBe(false);
    expect(()=>collectAssets([{schemaVersion:1,releaseId:'travel-books-v1',books:[book]}])).toThrow();
    expect(()=>validateTextLayerDocument(descriptor,{...doc,[key]:wrong})).toThrow();
  });
  it('rejects unsafe descriptor and unreviewed content shapes',()=>{
    const {descriptor,doc}=fixture();
    expect(textLayerDescriptorSchema.safeParse({...descriptor,bytes:MAX_TEXT_BYTES+1}).success).toBe(false);
    expect(textLayerDescriptorSchema.safeParse({...descriptor,uri:'https://evil.example/x.json'}).success).toBe(false);
    for(const href of ['javascript:alert(1)','http://metravel.by/x','https://metravel.by.evil.com/x','https://user@metravel.by/x','https://metravel.by/%0a','https://metravel.by/../x']){
      const changed=structuredClone(doc);
      if(changed.pages[0].status!=='verified')throw Error('fixture');
      changed.pages[0].blocks[1]={kind:'link',text:'Link',href};
      expect(()=>validateTextLayerDocument(descriptor,changed)).toThrow();
    }
    for(const pages of [[doc.pages[1],doc.pages[0],...doc.pages.slice(2)],doc.pages.slice(1),[...doc.pages.slice(0,2),{number:3,status:'unavailable',blocks:[]},doc.pages[3]],[doc.pages[0],{number:2,status:'blank'},...doc.pages.slice(2)]]){
      expect(()=>validateTextLayerDocument(descriptor,{...doc,pages})).toThrow();
    }
  });
});
