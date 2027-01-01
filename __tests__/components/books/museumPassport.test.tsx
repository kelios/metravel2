import React from 'react';
import {museumPassportFixture} from '../../services/book/readyBooks/museumPassportFixture';

// The Jest setup caches a non-focusable View instead of the web Pressable.
// Load the renderer and the passport in one fresh registry with real RNW.
jest.resetModules();
jest.doMock('react-native',()=>jest.requireActual('react-native-web'));
const {fireEvent,render,screen,within}:typeof import('@testing-library/react')=require('@testing-library/react');
const {default:MuseumPassportDetails}:typeof import('@/components/books/MuseumPassportDetails.web')=require('@/components/books/MuseumPassportDetails.web');
const {translate}:typeof import('@/i18n')=require('@/i18n');
const {trackReadyBookEvent}:typeof import('@/utils/growthFunnelAnalytics')=require('@/utils/growthFunnelAnalytics');

jest.mock('@/components/books/BooksFrame',()=>({BooksFrame:({children}:React.PropsWithChildren)=><main>{children}</main>}));
jest.mock('expo-router',()=>({useRouter:()=>({push:jest.fn()}),useLocalSearchParams:()=>({})}));
const mockMap=jest.fn((_props:{points:unknown[]})=><div data-testid="museum-map"/>);
jest.mock('@/components/books/MuseumPassportMap.web',()=>({__esModule:true,default:(props:{points:unknown[]})=>mockMap(props)}));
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
  expect(screen.getByText(translate('books:museumFilesLead'))).toBeTruthy();
  expect(screen.getByText(/90 ppi/).textContent).toContain(translate('books:printNotCertified'));
});

it('offers no envelope for an edition published without one',()=>{
  const {envelope,envelopePageCount,...earlier}=museumPassportFixture(),{container}=render(<MuseumPassportDetails passport={earlier}/>);
  expect(envelope&&envelopePageCount).toBeTruthy();
  expect(screen.queryByText(translate('books:museumEnvelope'))).toBeNull();
  expect(screen.queryByText(translate('books:museumFilesLead'))).toBeNull();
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
  const envelope=downloads[3];
  envelope.addEventListener('click',event=>event.preventDefault(),{once:true});
  fireEvent.click(envelope);
  expect(trackReadyBookEvent).toHaveBeenLastCalledWith('ReadyBookDownloadRequested',passport,expect.any(String),{
    artifactPurpose:'envelope',artifactComponent:'stickers',
  });
});

it('searches all Polish titles and resets without losing passport numbering or PDF anchors',()=>{
  const base=museumPassportFixture();
  const passport={...base,museums:base.museums.map((museum,index)=>index===0?{...museum,title:'Muzeum Łąki'}:museum)};
  const {container}=render(<MuseumPassportDetails passport={passport}/>);
  const search=screen.getByRole('searchbox',{name:translate('books:museumSearch')});
  const rows=()=>container.querySelectorAll('ol.rbe-route > li');
  fireEvent.change(search,{target:{value:'laki'}});
  expect(container.querySelector('details')).toBeNull();
  expect(rows()).toHaveLength(1);
  const first=screen.getByRole('link',{name:'Muzeum Łąki'});
  expect(first.closest('li')?.value).toBe(1);
  expect(first.getAttribute('href')).toBe(`${passport.read.uri}#page=${passport.museums[0].page}`);
  fireEvent.change(search,{target:{value:'13'}});
  expect(screen.getByRole('link',{name:'Muzeum 13'}).closest('li')?.value).toBe(13);
  const clear=screen.getByRole('button',{name:translate('books:museumSearchClear')});
  clear.focus();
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
  expect(rows()).toHaveLength(13);

  fireEvent.change(search,{target:{value:'no such title'}});
  expect(rows()).toHaveLength(0);
  expect(screen.getByText(translate('books:museumSearchEmpty'))).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:translate('books:museumShowAllPlaces')}));
  expect((search as HTMLInputElement).value).toBe('');
  expect(rows()).toHaveLength(13);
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
  const reset=()=>screen.getByRole('button',{name:translate('books:museumMarksReset')});
  fireEvent.click(reset());
  const cancel=screen.getByRole('button',{name:translate('books:bookPackCancel')});
  expect(document.activeElement).toBe(cancel);
  fireEvent.click(cancel);
  expect(document.activeElement).toBe(reset());
  fireEvent.click(reset());
  expect(mark(0)).toHaveProperty('checked',true);
  fireEvent.click(screen.getByRole('button',{name:translate('books:museumMarksClear')}));
  expect(mark(0)).toHaveProperty('checked',false);expect(localStorage.length).toBe(0);
  expect(document.activeElement).toBe(screen.getByText(translate('books:museumMarksCount',{count:'0',total:String(passport.museumCount)})));
  ui.unmount();localStorage.clear();
});

const krakow=()=>require('@/data/travelBooks/catalog.json').museumPassports.find((item:{id:string})=>item.id==='krakow-museum-passport');
const district=()=>screen.getByRole('combobox',{name:translate('books:museumDistrict')}) as HTMLSelectElement;
const listed=(container:HTMLElement)=>Array.from(container.querySelectorAll<HTMLLIElement>('ol.rbe-route > li')).map(row=>row.value);

it('filters the exact edition by a checked district and keeps numbers, pages and unknown places (#4676)',()=>{
  localStorage.clear();const passport=krakow();
  const {container}=render(<MuseumPassportDetails passport={passport}/>);
  expect(listed(container)).toHaveLength(97);
  fireEvent.change(district(),{target:{value:'1'}});
  const old=listed(container);
  expect(old).toEqual(expect.arrayContaining([1,3]));
  expect(old).not.toContain(4);
  expect([...old].sort((a,b)=>a-b)).toEqual(old);
  expect(screen.getByRole('link',{name:'Podziemia Rynku'}).getAttribute('href')).toBe(`${passport.read.uri}#page=${passport.museums[2].page}`);
  fireEvent.change(district(),{target:{value:'unknown'}});
  expect(listed(container)).toEqual([46,54,66,96]);
  fireEvent.change(district(),{target:{value:''}});
  expect(listed(container)).toHaveLength(97);
});

it('ignores places checked for another edition',()=>{
  localStorage.clear();const {container}=render(<MuseumPassportDetails passport={{...krakow(),revision:'next-edition'}}/>);
  expect(screen.queryByRole('combobox',{name:translate('books:museumDistrict')})).toBeNull();
  expect(screen.queryByRole('button',{name:translate('books:museumMapShow')})).toBeNull();
  expect(listed(container)).toHaveLength(97);
});

it('maps only confirmed entrances of the filtered places, on request (#4620)',async()=>{
  localStorage.clear();const passport=krakow();
  render(<MuseumPassportDetails passport={passport}/>);
  expect(mockMap).not.toHaveBeenCalled();
  const button=screen.getByRole('button',{name:translate('books:museumMapShow')});
  const region=()=>screen.queryByRole('region',{name:translate('books:museumMapTitle')});
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(region()).toBeNull();
  fireEvent.click(button);
  expect(await screen.findByTestId('museum-map')).toBeTruthy();
  expect(button.getAttribute('aria-expanded')).toBe('true');
  expect(region()?.contains(screen.getByTestId('museum-map'))).toBe(true);
  expect(button.textContent).toBe(translate('books:museumMapHide'));
  const shown=()=>mockMap.mock.calls.at(-1)![0].points as {number:number;pdfHref:string;officialHref:string}[];
  expect(shown()).toHaveLength(33);
  expect(shown()[0]).toMatchObject({number:1,pdfHref:`${passport.read.uri}#page=${passport.museums[0].page}`,officialHref:'https://wawel.krakow.pl/co-zwiedzac'});
  const rest=translate('books:museumMapRest');
  expect(screen.getByText(`${translate('books:museumMapCount',{count:'33',total:'97'})} ${rest}`)).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'zamek kr'}});
  expect(shown().map(point=>point.number)).toEqual([1]);
  expect(screen.getByText(translate('books:museumMapCount',{count:'1',total:'1'}))).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:''}});
  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(region()).toBeNull();
  fireEvent.change(district(),{target:{value:'unknown'}});
  expect(screen.queryByRole('button',{name:translate('books:museumMapShow')})).toBeNull();
  expect(screen.queryByTestId('museum-map')).toBeNull();
  expect(screen.getByText(translate('books:museumMapNone')).getAttribute('role')).toBe('status');
  fireEvent.change(district(),{target:{value:'1'}});
  fireEvent.click(screen.getByRole('button',{name:translate('books:museumMapShow')}));
  expect(region()).not.toBeNull();
  fireEvent.change(district(),{target:{value:'unknown'}});
  expect(region()).toBeNull();
  expect(screen.queryByRole('button',{name:translate('books:museumMapHide')})).toBeNull();
  expect(screen.getByText(translate('books:museumMapNone'))).toBeTruthy();
});

it('offers only a reset for an empty selection even with an open map (#4620)',async()=>{
  localStorage.clear();const {container}=render(<MuseumPassportDetails passport={krakow()}/>);
  fireEvent.click(screen.getByRole('button',{name:translate('books:museumMapShow')}));
  await screen.findByTestId('museum-map');
  const search=screen.getByRole('searchbox');
  fireEvent.change(search,{target:{value:'no such title'}});
  expect(listed(container)).toEqual([]);
  expect(screen.queryByTestId('museum-map')).toBeNull();
  expect(screen.queryByText(translate('books:museumMapNone'))).toBeNull();
  for(const key of ['museumMapShow','museumMapHide','museumSearchClear'] as const){
    expect(screen.queryByRole('button',{name:translate(`books:${key}`)})).toBeNull();
  }
  fireEvent.click(screen.getByRole('button',{name:translate('books:museumShowAllPlaces')}));
  expect(document.activeElement).toBe(search);
  expect(listed(container)).toHaveLength(97);
});

it('filters by browser marks and keeps keyboard focus next to a row that leaves the list (#4620)',()=>{
  localStorage.clear();const passport=museumPassportFixture();
  const {container}=render(<MuseumPassportDetails passport={passport}/>);
  const visit=screen.getByRole('combobox',{name:translate('books:museumVisitFilter')});
  const box=(number:number)=>screen.getByRole('checkbox',{name:new RegExp(`· Muzeum ${number}$`)});
  fireEvent.click(box(2));
  fireEvent.change(visit,{target:{value:'visited'}});
  expect(listed(container)).toEqual([2]);
  box(2).focus();fireEvent.click(box(2));
  expect(listed(container)).toEqual([]);
  expect(document.activeElement?.textContent).toBe(translate('books:museumSearchEmpty'));
  fireEvent.change(visit,{target:{value:'unvisited'}});
  box(3).focus();fireEvent.click(box(3));
  expect(listed(container)).not.toContain(3);
  expect(document.activeElement).toBe(box(4));
  localStorage.clear();
});

it('keeps the map view while marks do not change the filtered places (#4620)',async()=>{
  localStorage.clear();const passport=krakow();
  render(<MuseumPassportDetails passport={passport}/>);
  fireEvent.click(screen.getByRole('button',{name:translate('books:museumMapShow')}));
  await screen.findByTestId('museum-map');
  const points=()=>mockMap.mock.calls.at(-1)![0].points;
  const before=points(),calls=mockMap.mock.calls.length;
  fireEvent.click(screen.getByRole('checkbox',{name:/· Podziemia Rynku$/}));
  expect(mockMap.mock.calls.length).toBeGreaterThan(calls);
  expect(points()).toBe(before);
  localStorage.clear();
});

it('returns focus to the search when an empty result without a query is reset (#4676)',()=>{
  localStorage.clear();const {container}=render(<MuseumPassportDetails passport={museumPassportFixture()}/>);
  fireEvent.change(screen.getByRole('combobox',{name:translate('books:museumVisitFilter')}),{target:{value:'visited'}});
  expect(listed(container)).toEqual([]);
  const all=screen.getByRole('button',{name:translate('books:museumShowAllPlaces')});
  all.focus();fireEvent.click(all);
  expect(listed(container)).toHaveLength(13);
  expect(document.activeElement).toBe(screen.getByRole('searchbox'));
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

it('carries visits into the envelope edition, filters, opens the right page and saves both marks',()=>{
  const passport=krakow(),key=`mt:museum-visits:v1:${passport.id}`;
  expect(passport.revision).toBe('2026-12-30-sticker-envelope-v1');
  const previous=JSON.stringify({revision:'2026-11-28-paper-theatre-v1',visited:[3]});
  localStorage.clear();localStorage.setItem(key,previous);
  const {container}=render(<MuseumPassportDetails passport={passport}/>);
  const visit=screen.getByRole('combobox',{name:translate('books:museumVisitFilter')});
  fireEvent.change(visit,{target:{value:'visited'}});
  fireEvent.change(district(),{target:{value:'1'}});
  expect(listed(container)).toEqual([3]);
  const pdf=screen.getByRole('link',{name:'Podziemia Rynku'});
  expect(pdf.getAttribute('href')).toBe(`${passport.read.uri}#page=${passport.museums[2].page}`);
  pdf.addEventListener('click',event=>event.preventDefault(),{once:true});
  fireEvent.click(pdf);
  expect(trackReadyBookEvent).toHaveBeenLastCalledWith('ReadyBookPreviewOpened',passport,expect.any(String));
  expect(localStorage.getItem(key)).toBe(previous);
  fireEvent.change(visit,{target:{value:''}});
  fireEvent.click(screen.getByRole('checkbox',{name:/· Zamek Królewski na Wawelu$/}));
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({revision:passport.revision,visited:[1,3]});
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
