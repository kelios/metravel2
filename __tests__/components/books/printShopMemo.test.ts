import {printShopMemo} from '@/components/books/edition/PrintShopMemo.web';
import {bookArtifactFilename} from '@/services/book/readyBooks/artifactFilename';
import {bookPackPlan} from '@/services/book/readyBooks/bookPackPlan';
import {bookT} from '@/components/books/bookCopy';
import {publishedFixture} from '../../services/book/readyBooks/publicationFixtures';
import catalogue from '@/data/travelBooks/catalog.json';
import {printProfileSchema} from '@/data/travelBooks/schema/profiles';

// The legacy fixture has only trim geometry. A current publication separately
// records the authoritative bleed of both print-shop PDFs.
const currentFixture=()=>{
  const book=publishedFixture();
  return {...book,profiles:book.profiles.map(profile=>({...profile,printShopBleedMm:3 as const}))};
};
it('copies exact profile print-shop body/cover names, geometry and caution without home files (#4621)',()=>{
  const original=currentFixture(),profileId='album-a5';
  const book={...original,artifacts:original.artifacts.map(file=>file.purpose==='print-shop'?{...file,sha256:'f'.repeat(64)}:file.purpose==='read'?{...file,sha256:'e'.repeat(64)}:file)};
  const memo=printShopMemo(book,profileId,bookT)!;
  const shop=book.artifacts.filter(a=>a.profileId===profileId&&a.purpose==='print-shop');
  expect(shop).toHaveLength(2);for(const file of shop)expect(memo).toContain(bookArtifactFilename(book,file));
  for(const file of book.artifacts.filter(a=>a.profileId===profileId&&a.purpose==='home-sewn'))expect(memo).not.toContain(bookArtifactFilename(book,file));
  expect(memo).toContain('148');expect(memo).toContain('210');expect(memo).toContain('100%');
  expect(memo).toContain(bookT('memoPhysicalCheck'));
  expect(printShopMemo(book,'unknown',bookT)).toBeNull();
});

it('names actual visible read filenames for byte-identical print-shop aliases and distinguishes ZIP names',()=>{
  const original=currentFixture(),profileId='album-a5';
  const read=original.artifacts.filter(a=>a.profileId===profileId&&a.purpose==='read');
  const book={...original,artifacts:original.artifacts.map(file=>file.profileId===profileId&&file.purpose==='print-shop'?{...file,sha256:read.find(a=>a.component===file.component)!.sha256}:file)};
  const memo=printShopMemo(book,profileId,bookT)!;
  for(const file of read)expect(memo).toContain(bookArtifactFilename(book,file));
  const shop=book.artifacts.filter(a=>a.profileId===profileId&&a.purpose==='print-shop');
  for(const file of shop)expect(memo).not.toContain(bookArtifactFilename(book,file));
  const withZip={...book,artifacts:[...book.artifacts,{...read[0],id:'instruction',purpose:'instructions' as const,component:'instructions' as const}]};
  const zipMemo=printShopMemo(withZip,profileId,bookT)!;
  for(const file of shop)expect(zipMemo).toContain(bookArtifactFilename(book,file));
  for(const file of read)expect(zipMemo).toContain(bookArtifactFilename(book,file));
});

it('uses the exact sanitized name of the ZIP entry for an alias with a slash in a thematic title',()=>{
  const original=currentFixture(),profileId='album-a5';
  const source=original.artifacts.find(a=>a.profileId===profileId&&a.purpose==='read')!;
  const book={...original,title:'Mountain / river',sourceContract:'thematic-v1' as const,artifacts:[...original.artifacts.map(file=>file.profileId===profileId&&file.purpose==='print-shop'?{...file,sha256:original.artifacts.find(a=>a.profileId===profileId&&a.purpose==='read'&&a.component===file.component)!.sha256}:file),{...source,id:'instruction',purpose:'instructions' as const,component:'instructions' as const}]} as import('@/services/book/readyBooks/publication').PublishedBook;
  const memo=printShopMemo(book,profileId,bookT)!;
  const pack=bookPackPlan(book,profileId,'print-shop')!;
  for(const entry of pack.entries.filter(entry=>entry.file.purpose==='print-shop')){expect(entry.name).not.toContain('/');expect(memo).toContain(entry.name);}
});

it('uses actual current publication print-shop bleed, not trim bleed, for both formats (#4621)',()=>{
  const summary=catalogue.books.find(book=>book.slug==='belarus')!;
  const book={...currentFixture(),profiles:summary.profiles.map(profile=>printProfileSchema.parse(profile))};
  for(const id of ['album-a5','pocket-150x100'] as const){
    const profile=book.profiles.find(item=>item.id===id)!;
    expect(profile.bleedMm).toBe(0);
    expect(profile.printShopBleedMm).toBe(3);
    const memo=printShopMemo(book,id,bookT)!;
    expect(memo).toContain(bookT('memoEdition',{title:book.title,width:String(profile.widthMm),height:String(profile.heightMm),bleed:'3'}));
    expect(memo).not.toContain(bookT('memoEdition',{title:book.title,width:String(profile.widthMm),height:String(profile.heightMm),bleed:'0'}));
  }
});

it('supports verified 2 mm and refuses a legacy profile with unconfirmed shop bleed',()=>{
  const book=currentFixture();
  const profiles=book.profiles.map(profile=>({...profile,printShopBleedMm:2 as const}));
  const memo=printShopMemo({...book,profiles},'album-a5',bookT)!;
  expect(memo).toContain(bookT('memoEdition',{title:book.title,width:'148',height:'210',bleed:'2'}));
  expect(printShopMemo(publishedFixture(),'album-a5',bookT)).toBeNull();
});
