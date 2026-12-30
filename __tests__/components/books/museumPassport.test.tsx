import React from 'react';
import {fireEvent,render,screen,within} from '@testing-library/react';
import MuseumPassportDetails from '@/components/books/MuseumPassportDetails.web';
import {museumPassportFixture} from '../../services/book/readyBooks/museumPassportFixture';
import {translate} from '@/i18n';
import {trackReadyBookEvent} from '@/utils/growthFunnelAnalytics';

jest.mock('@/components/books/BooksFrame',()=>({BooksFrame:({children}:React.PropsWithChildren)=><main>{children}</main>}));
jest.mock('expo-router',()=>({useRouter:()=>({push:jest.fn()}),useLocalSearchParams:()=>({})}));
jest.mock('@/utils/growthFunnelAnalytics',()=>({trackReadyBookEvent:jest.fn()}));

it('downloads five distinct exact files and exposes print geometry without embedding PDFs',()=>{
  const passport=museumPassportFixture(),{container}=render(<MuseumPassportDetails passport={passport}/>);
  const downloads=Array.from(container.querySelectorAll('a[download]'));
  expect(downloads.map(anchor=>anchor.getAttribute('href'))).toEqual([passport.read.uri,passport.booklet.uri,passport.wrapCover.uri,passport.stickers.uri,passport.envelope?.uri]);
  expect(downloads.map(anchor=>anchor.getAttribute('download'))).toEqual(['read.pdf','booklet-a3.pdf','cover-a3.pdf','stickers-a4.pdf','envelope-a4.pdf']);
  expect(container.querySelector('iframe,object,embed')).toBeNull();
  expect(screen.getByText(translate('books:museumBookletHint'))).toBeTruthy();
  expect(screen.getByText(translate('books:museumWrapHint'))).toBeTruthy();
  expect(screen.getByText(translate('books:museumStickersHint'))).toBeTruthy();
  expect(screen.getByText(translate('books:museumEnvelopeHint'))).toBeTruthy();
  expect(screen.getByText(/90 ppi/).textContent).toContain(translate('books:printNotCertified'));
});

it('offers no envelope for an edition published without one',()=>{
  const {envelope,envelopePageCount,...earlier}=museumPassportFixture(),{container}=render(<MuseumPassportDetails passport={earlier}/>);
  expect(envelope&&envelopePageCount).toBeTruthy();
  expect(screen.queryByText(translate('books:museumEnvelope'))).toBeNull();
  expect(container.querySelectorAll('a[download]')).toHaveLength(4);
});

it('keeps all numbered PDF destinations in the document with a native pre-hydration disclosure',()=>{
  const passport=museumPassportFixture(),{container}=render(<MuseumPassportDetails passport={passport}/>);
  const disclosure=screen.getByText(translate('books:museumShowAll',{count:'13'})).closest('details');
  expect(disclosure).not.toBeNull();
  expect(disclosure?.open).toBe(false);
  expect(disclosure?.querySelector('summary')).toBeTruthy();
  for(const museum of passport.museums){
    const destination=Array.from(container.querySelectorAll('a')).find(anchor=>anchor.textContent===museum.title);
    expect(destination?.getAttribute('href')).toBe(`${passport.read.uri}#page=${museum.page}`);
  }
  expect(disclosure?.querySelector('a')?.textContent).toBe('Muzeum 13');
});


it('offers a direct A4 reading action and puts print disclosure before the print files',()=>{
  const passport=museumPassportFixture();
  render(<MuseumPassportDetails passport={passport}/>);
  const read=screen.getByRole('link',{name:translate('books:museumRead'),exact:true});
  const print=screen.getByRole('link',{name:translate('books:museumFiles'),exact:true});
  expect(read.getAttribute('href')).toBe(passport.read.uri);
  expect(read.classList.contains('rbe-btn-primary')).toBe(true);
  expect(read.hasAttribute('download')).toBe(false);
  expect(print.getAttribute('href')).toBe('#museum-passport-downloads');

  const reading=screen.getByRole('region',{name:translate('books:read')});
  expect(reading.querySelectorAll('a[download]')).toHaveLength(1);
  const printing=screen.getByRole('region',{name:translate('books:museumFiles')});
  const note=within(printing).getByText(/90 ppi/);
  const downloads=Array.from(printing.querySelectorAll('a[download]'));
  expect(downloads.map(link=>link.getAttribute('href'))).toEqual([
    passport.booklet.uri,passport.wrapCover.uri,passport.stickers.uri,passport.envelope?.uri,
  ]);
  expect(note.compareDocumentPosition(downloads[0])&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  read.addEventListener('click',event=>event.preventDefault(),{once:true});
  downloads[0].addEventListener('click',event=>event.preventDefault(),{once:true});
  fireEvent.click(read);
  fireEvent.click(downloads[0]);
  expect(trackReadyBookEvent).toHaveBeenCalledWith('ReadyBookPreviewOpened',passport,expect.any(String));
  expect(trackReadyBookEvent).toHaveBeenCalledWith('ReadyBookDownloadRequested',passport,expect.any(String),{
    artifactPurpose:'booklet',artifactComponent:'body',
  });
});

it('searches all Polish titles and resets without losing passport numbering or PDF anchors',()=>{
  const base=museumPassportFixture();
  const passport={...base,museums:base.museums.map((museum,index)=>index===0?{...museum,title:'Muzeum Łąki'}:museum)};
  const {container}=render(<MuseumPassportDetails passport={passport}/>);
  const disclosure=container.querySelector('details')!;
  disclosure.open=true;
  const search=within(disclosure).getByRole('searchbox',{name:translate('books:museumSearch')});
  fireEvent.change(search,{target:{value:'laki'}});
  const first=within(disclosure).getByRole('link',{name:'Muzeum Łąki'});
  expect(first.closest('li')?.value).toBe(1);
  expect(first.getAttribute('href')).toBe(`${passport.read.uri}#page=${passport.museums[0].page}`);
  fireEvent.change(search,{target:{value:'13'}});
  expect(within(disclosure).getByRole('link',{name:'Muzeum 13'}).closest('li')?.value).toBe(13);
  fireEvent.change(search,{target:{value:'no such title'}});
  expect(within(disclosure).getByRole('status').textContent).toBe(translate('books:museumSearchEmpty'));
  disclosure.open=false;
  expect(screen.getByRole('link',{name:'Muzeum Łąki'})).toBeTruthy();
  disclosure.open=true;
  expect((search as HTMLInputElement).value).toBe('no such title');
  const clear=within(disclosure).getByRole('button',{name:translate('books:museumSearchClear')});
  clear.focus();
  expect(document.activeElement).toBe(clear);
  const originalFocus=search.focus.bind(search);
  const focus=jest.spyOn(search,'focus').mockImplementation(options=>{
    expect(clear.isConnected).toBe(false);
    originalFocus(options);
  });
  fireEvent.click(clear);
  expect(focus).toHaveBeenCalledWith({preventScroll:true});
  expect(document.activeElement).toBe(search);
  focus.mockRestore();
  const ordinaryFocus=jest.spyOn(search,'focus');
  fireEvent.change(search,{target:{value:'alternate'}});
  fireEvent.change(search,{target:{value:''}});
  expect(ordinaryFocus).not.toHaveBeenCalled();
  ordinaryFocus.mockRestore();
  expect(container.querySelectorAll('ol.rbe-route > li')).toHaveLength(13);
});

it('renders verified official sites separately from the original PDF destinations',()=>{
  const base=museumPassportFixture();
  const names=['Zamek Królewski na Wawelu','Muzeum Książąt Czartoryskich','Podziemia Rynku'];
  const expected=['https://wawel.krakow.pl/co-zwiedzac','https://mnk.pl/oddzialy/czartoryscy/','https://muzeumkrakowa.pl/oddzialy/rynek-podziemny'];
  const passport={...base,slug:'krakow-museum-passport',museums:base.museums.map((museum,index)=>({...museum,title:names[index]??museum.title}))};
  render(<MuseumPassportDetails passport={passport}/>);
  names.forEach((name,index)=>{
    const pdf=screen.getByRole('link',{name,exact:true});
    const official=within(pdf.closest('li')!).getByRole('link',{name:new RegExp(translate('books:museumOfficialSource'))});
    expect(pdf.getAttribute('href')).toBe(`${passport.read.uri}#page=${passport.museums[index].page}`);
    expect(official.getAttribute('href')).toBe(expected[index]);
  });
  const unverified=screen.getByRole('link',{name:'Muzeum 4'});
  expect(unverified.closest('li')?.querySelectorAll('a')).toHaveLength(1);
});

it('matches only rechecked website sources to real passport rows',()=>{
  const {officialMuseumUrls}=require('@/components/books/krakowMuseumOfficialSources');
  const catalogue=require('@/data/travelBooks/catalog.json');
  const edition=catalogue.museumPassports.find((item:{slug:string})=>item.slug==='krakow-museum-passport');
  const published=new Set(edition.museums.map((museum:{title:string})=>museum.title));
  expect(officialMuseumUrls.size).toBe(55);
  for(const [title,raw] of officialMuseumUrls){
    const url=new URL(raw);
    expect(published.has(title)).toBe(true);
    expect(url.protocol).toBe('https:');
    expect(url.pathname).not.toMatch(/\.pdf$/i);
  }
  expect(officialMuseumUrls.has('Muzeum Banksy')).toBe(false);
  expect(officialMuseumUrls.has('MICET – Muzeum Interaktywne')).toBe(false);
});

it('stores explicit museum marks only in this browser, restores and resets with confirmation (#4619)',()=>{
  localStorage.clear();const passport=museumPassportFixture();
  let ui=render(<MuseumPassportDetails passport={passport}/>);
  expect(localStorage.length).toBe(0);
  const mark=(index:number)=>screen.getByRole('checkbox',{name:`${translate('books:museumVisited')} · ${passport.museums[index].title}`});
  const before=jest.mocked(trackReadyBookEvent).mock.calls.length;
  fireEvent.click(mark(0));fireEvent.click(mark(1));
  expect(jest.mocked(trackReadyBookEvent).mock.calls.length).toBe(before);
  expect(screen.getByText(translate('books:museumMarksCount',{count:'2',total:String(passport.museumCount)}))).toBeTruthy();
  ui.unmount();ui=render(<MuseumPassportDetails passport={passport}/>);
  expect(mark(0)).toHaveProperty('checked',true);expect(mark(1)).toHaveProperty('checked',true);
  fireEvent.click(screen.getByRole('button',{name:translate('books:museumMarksReset')}));
  expect(mark(0)).toHaveProperty('checked',true);
  fireEvent.click(screen.getByRole('button',{name:translate('books:museumMarksClear')}));
  expect(mark(0)).toHaveProperty('checked',false);expect(localStorage.length).toBe(0);
  ui.unmount();localStorage.clear();
});

it('keeps earlier marks when a new revision has the same museum numbering, and only then',()=>{
  const {sameMuseumNumbering}=require('@/components/books/useMuseumVisitMarks.web');
  const [[revision,[earlier]]]=Object.entries(sameMuseumNumbering) as [string,string[]][];
  const base=museumPassportFixture(),key=`mt:museum-visits:v1:${base.id}`;
  const visited=(current:string,stored:string)=>{
    localStorage.setItem(key,JSON.stringify({revision:stored,visited:[1,3]}));
    const ui=render(<MuseumPassportDetails passport={{...base,revision:current}}/>);
    const count=ui.container.querySelectorAll('input[type="checkbox"]:checked').length;
    ui.unmount();return count;
  };
  expect(visited(revision,earlier)).toBe(2);
  expect(visited(revision,'unknown.1')).toBe(0);
  expect(visited('unknown.2',earlier)).toBe(0);
  localStorage.clear();
});

it('declares the same numbering only for revisions whose published museum lists match',()=>{
  const fs=require('node:fs') as typeof import('node:fs');
  const {sameMuseumNumbering}=require('@/components/books/useMuseumVisitMarks.web');
  const source=require('@/data/travelBooks/museumPassports/krakow.json');
  const lists=new Map<string,string[]>([[source.revision,source.museums.map((museum:{name:string})=>museum.name)]]);
  for(const file of fs.readdirSync('data/travelBooks/releases')){
    for(const passport of JSON.parse(fs.readFileSync(`data/travelBooks/releases/${file}`,'utf8')).museumPassports??[]){
      lists.set(passport.revision,passport.museums.map((museum:{title:string})=>museum.title));
    }
  }
  for(const [revision,earlier] of Object.entries(sameMuseumNumbering) as [string,string[]][]){
    expect(lists.get(revision)).toBeDefined();
    for(const prior of earlier)expect(lists.get(prior)).toEqual(lists.get(revision));
  }
});
