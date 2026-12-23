import {bookAssemblyPaper} from '@/components/books/bookArtifacts';
import type {PublishedArtifact} from '@/services/book/readyBooks/publication';
const file=(purpose:PublishedArtifact['purpose'],component:PublishedArtifact['component'],pageCount:number,controlFor?:PublishedArtifact['controlFor'])=>({purpose,component,pageCount,controlFor}) as PublishedArtifact;
it('counts only the exact assembly body and cover separately from check sheets and sticker variants (#4617)',()=>{
  const files=[file('home-rings','body',54),file('home-rings','cover',2),file('control','body',5,'home-rings'),file('control','cover',4,'home-rings'),file('home-sewn','body',56),file('control','body',2,'home-sewn'),file('stickers','stickers',2),file('print-shop','body',108)];
  expect(bookAssemblyPaper(files,'home-rings')).toEqual({bodySheets:27,coverSheets:1,total:28,controls:5});
  expect(bookAssemblyPaper(files,'home-sewn')).toEqual({bodySheets:28,coverSheets:null,total:28,controls:1});
  expect(bookAssemblyPaper(files.slice(-2),'home-rings')).toBeNull();
});
