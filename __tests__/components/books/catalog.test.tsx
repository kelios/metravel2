import React from 'react';
import {render,screen,fireEvent} from '@testing-library/react';
import Catalog from '@/components/books/catalog/ReadyBooksCatalogContent.web';
import CatalogPage from '@/components/books/catalog/ReadyBooksCatalog.web';
import {getFixedTranslator} from '@/i18n';
import {catalogueReturnHref} from '@/components/books/catalog/catalogueLocation';
import type {ReadyBookSummary} from '@/services/book/readyBooks/bookMetadata';
import {publishedFixture} from '../../services/book/readyBooks/publicationFixtures';
import {thematicPublished} from '../../services/book/readyBooks/thematicFixtures';
jest.mock('@/i18n',()=>({...jest.requireActual('@/i18n'),translate:(key:string)=>key.replace(/^books:/,'')}));
let mockExploreLocale:'ru'|'be'|'uk'|'pl'|'en'|undefined;
jest.mock('@/components/books/bookCopy',()=>({...jest.requireActual('@/components/books/bookCopy'),useBookCopy:()=>((key:string,params?:Record<string,unknown>)=>key==='explore'&&mockExploreLocale?jest.requireActual('@/i18n').getFixedTranslator(mockExploreLocale)('books:explore'):params?key+':'+JSON.stringify(params):key)}));
jest.mock('@/components/books/BooksFrame',()=>({BooksFrame:({children,title,description,heading=true}:any)=><main data-description={description}>{heading&&<h1>{title}</h1>}{children}</main>}));
jest.mock('expo-router',()=>({useRouter:()=>({push:jest.fn()})}));
jest.mock('@/services/book/readyBooks/catalog',()=>({readyBooks:[],miniDiaries:[],museumPassports:[]}));
jest.mock('@/services/book/readyBooks/seriesCatalog',()=>({...jest.requireActual('@/services/book/readyBooks/seriesCatalog'),bookSeries:[]}));
const books=require('@/services/book/readyBooks/catalog').readyBooks;
const series=require('@/services/book/readyBooks/seriesCatalog').bookSeries;
const miniDiaries=require('@/services/book/readyBooks/catalog').miniDiaries;
const museumPassports=require('@/services/book/readyBooks/catalog').museumPassports;
afterEach(()=>{mockExploreLocale=undefined;books.splice(0);series.splice(0);miniDiaries.splice(0);museumPassports.splice(0);});
describe('book catalogue',()=>{
  it('never offers fake downloads while publication is not ready',()=>{
    render(<Catalog/>);expect(screen.getByText('preparing')).toBeTruthy();expect(screen.queryByRole('link')).toBeNull();
  });
  it('shows the editorial language, both physical formats and exact edition URL',()=>{
    books.push(publishedFixture());render(<Catalog/>);
    expect(screen.getByText('language')).toBeTruthy();expect(screen.getByText(/catalogSizes.*sizePocketShort · sizeAlbumShort/)).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/books/belarus');expect(screen.queryByText('partial')).toBeNull();
    expect(screen.queryByText('order')).toBeNull();
  });
});

it('shows planned series without links and filters them by declared theme',()=>{
  series.push(...require('@/data/travelBooks/series/catalog.json').series.map((item:any)=>({...item,status:'planned'})));
  books.push(publishedFixture());
  render(<Catalog/>);
  expect(screen.getAllByText('seriesPlanned')).toHaveLength(2);
  fireEvent.click(screen.getByRole('radio',{name:'themeMountains'}));
  expect(screen.getByRole('heading',{name:'Горы Польши'})).toBeTruthy();
  expect(screen.queryByRole('heading',{name:'Замки Польши'})).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('radio',{name:'themeMixed'}));
  expect(screen.getByRole('link').getAttribute('href')).toBe('/books/belarus?theme=mixed');
  expect(screen.queryByText('seriesPlanned')).toBeNull();
});

it('offers only published editions from a ready series and never substitutes a country book',()=>{
  series.push(...require('@/data/travelBooks/series/catalog.json').series.map((item:any)=>({...item,status:'ready'})));
  const mountain={...thematicPublished(),id:'poland-mountains-memory',slug:'poland-mountains',title:'Горы Польши',visualStyle:'photo' as const};
  books.push(publishedFixture(),mountain);
  render(<Catalog/>);
  fireEvent.click(screen.getByRole('radio',{name:'themeMountains'}));
  expect(screen.getByRole('link').getAttribute('href')).toBe('/books/poland-mountains?theme=mountains');
  expect(screen.queryByText('seriesPlanned')).toBeNull();
  expect(screen.getByRole('heading',{name:'Горы Польши'}).getAttribute('lang')).toBe('ru');
  expect(screen.getByText(/^promisePlMountains:/)).toBeTruthy();
  fireEvent.click(screen.getByRole('radio',{name:'themeCastles'}));
  expect(screen.getByText('seriesPlanned')).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
});

it.each([31,37])('shows data-driven counts for a valid %i-place edition',count=>{
  const book=publishedFixture(count);
  books.push(book);
  render(<Catalog/>);
  expect(screen.getByText('chipPlaces:'+JSON.stringify({count:book.stopCount,value:String(book.stopCount)}))).toBeTruthy();
  expect(screen.getByText('chipPages:'+JSON.stringify({count:book.bodyPageCount,value:String(book.bodyPageCount)}))).toBeTruthy();
  expect(book.stopCount).toBe(count);
  expect(book.bodyPageCount).toBeGreaterThan(56);
});

it('shows quest count and volume without presenting quests as places',()=>{
  const base=publishedFixture(37);
  const summary:ReadyBookSummary={
    kind:'quests',seriesId:'poland-quests',volume:2,id:'poland-quests-2',slug:'poland-quests-2',
    title:'Польша. Квесты, часть 2',country:'PL',revision:base.revision,contentLocale:base.contentLocale,
    status:base.status,coverUri:base.coverUri.replace(`/${base.id}/`,'/poland-quests-2/'),stopCount:37,bodyPageCount:156,
    profiles:base.profiles,missing:base.missing,
    metadata:{kind:'book-metadata',bookId:'poland-quests-2',revision:base.revision,
      uri:`https://metravel.by/travel-books/poland-quests-2/${base.revision}/book.json`,mime:'application/json',bytes:123,sha256:'a'.repeat(64)},
  };
  books.push(summary);
  render(<Catalog/>);
  expect(screen.getByText('chipQuests:'+JSON.stringify({count:37,value:'37'}))).toBeTruthy();
  expect(screen.queryByText(/^chipPlaces:/)).toBeNull();
  expect(screen.queryByText(/^style:/)).toBeNull();
  expect(screen.getByRole('heading',{name:'Польша. Квесты, часть 2'})).toBeTruthy();
  expect(screen.queryByText(/^styleBenefit/)).toBeNull();
  // Only the first part announces the reserved second part.
  expect(screen.queryByText('questNextPart')).toBeNull();
});

it('names the visual style of every edition and keeps the watercolor default for legacy metadata',()=>{
  books.push(publishedFixture(31),publishedFixture(31,{id:'belarus-photo-memory',slug:'belarus-photo',title:'Беларусь. Фотокнига воспоминаний',visualStyle:'photo'}));
  const first=render(<Catalog/>);
  expect(screen.getByRole('heading',{name:'countryBY'})).toBeTruthy();
  expect(screen.getByRole('link',{name:/styleWatercolor/})).toBeTruthy();
  expect(screen.getByRole('link',{name:/stylePhoto/})).toBeTruthy();
  first.unmount();
  books[0].missing=['provider-acceptance','paper-check'];
  render(<Catalog/>);
  // Release-audit notes stay in data, never on the public catalogue (#2944).
  expect(screen.queryByText('digitalKit')).toBeNull();
  expect(screen.queryByText('partial')).toBeNull();
  expect(screen.getAllByRole('link').map(link=>link.getAttribute('href'))).toEqual(['/books/belarus','/books/belarus-photo']);
});

it('loads the landing inside the route frame: one hero h1, steps, edition choice and questions (#2970)',async()=>{
  books.push(publishedFixture());
  render(<CatalogPage/>);
  // The landing is a lazy chunk; a cold transform under a loaded machine exceeds the 1 s default.
  expect(await screen.findByRole('heading',{level:1,name:'catalogTitle'},{timeout:10000})).toBeTruthy();
  expect(screen.getAllByRole('heading',{level:1})).toHaveLength(1);
  // `/books` has its own snippet; the shared `intro` stays the short tail of every edition description.
  expect(document.querySelector('main')?.getAttribute('data-description')).toBe('catalogDescription');
  expect(screen.queryByRole('status')).toBeNull();
  const hrefs=screen.getAllByRole('link').map(link=>link.getAttribute('href'));
  expect(hrefs).toEqual(expect.arrayContaining(['#books-choose','#books-steps','/books/belarus']));
  for(const id of ['books-choose','books-steps'])expect(document.getElementById(id)?.getAttribute('tabindex')).toBe('-1');
  expect(screen.getByRole('heading',{level:2,name:'catalogStepsTitle'})).toBeTruthy();
  expect(screen.getByRole('heading',{level:2,name:'catalogChooseTitle'}).compareDocumentPosition(screen.getByRole('heading',{level:2,name:'catalogStepsTitle'}))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(screen.getByRole('heading',{level:2,name:'faqTitle'})).toBeTruthy();
});

it('keeps all style links in one country card and combines the country and topic filters',()=>{
  for(const visualStyle of [undefined,'fantasy','graphic'] as const){
    const book=publishedFixture();
    books.push({...book,id:book.id+(visualStyle??''),slug:book.slug+(visualStyle??''),...(visualStyle?{visualStyle}:{})});
  }
  render(<Catalog/>);
  expect(screen.getAllByRole('heading',{level:4}).map(heading=>heading.textContent)).toEqual(['countryBY']);
  expect(screen.getAllByRole('link').map(link=>link.getAttribute('href'))).toEqual(['/books/belarus','/books/belarusfantasy','/books/belarusgraphic']);
  expect(screen.getByText('styleBenefitGraphic')).toBeTruthy();
  fireEvent.click(screen.getByRole('radio',{name:'countryPL'}));
  // One condition: the way out is the reset (#3619).
  expect(screen.getByText('noBooksFor:'+JSON.stringify({conditions:'countryPL'}))).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'resetBookFilters'}));
  expect(screen.getByRole('radio',{name:'countryAll'})).toHaveProperty('checked',true);
  // The reset changed the country only: focus lands on that group, not on the untouched theme.
  expect(document.activeElement).toBe(screen.getByRole('radio',{name:'countryAll'}));
  expect(screen.getAllByRole('link')).toHaveLength(3);
});

it('gives short diaries their own purpose and keeps the castle diary in the castle filter',()=>{
  miniDiaries.push(...require('@/data/travelBooks/catalog.json').miniDiaries);
  books.push(publishedFixture());
  render(<Catalog/>);
  const short=screen.getByRole('region',{name:'miniCatalogTitle'});
  const full=screen.getByRole('region',{name:'fullCatalogTitle'});
  expect(short.querySelectorAll('article')).toHaveLength(2);
  expect(full.querySelectorAll('article')).toHaveLength(1);
  expect(short.textContent).toContain('miniCatalogLead');
  fireEvent.click(screen.getByRole('radio',{name:'themeCastles'}));
  expect(screen.getByRole('heading',{name:'По следам башен'})).toBeTruthy();
  expect(screen.queryByRole('heading',{name:'Беларусь у воды'})).toBeNull();
  expect(screen.queryByRole('region',{name:'fullCatalogTitle'})).toBeNull();
  fireEvent.click(screen.getByRole('radio',{name:'countryPL'}));
  // Both conditions are named; only dropping the country brings books back (#3619).
  expect(screen.getByText('noBooksFor:'+JSON.stringify({conditions:'themeCastles · countryPL'}))).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.queryByRole('button',{name:/^showCountryAllThemes/})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'showThemeAllCountries:'+JSON.stringify({theme:'themeCastles'})}));
  expect(screen.getByRole('radio',{name:'themeCastles'})).toHaveProperty('checked',true);
  expect(document.activeElement).toBe(screen.getByRole('radio',{name:'countryAll'}));
  expect(screen.getByRole('heading',{name:'По следам башен'})).toBeTruthy();
});

it('offers a published short diary even when no full book is available',()=>{
  miniDiaries.push(require('@/data/travelBooks/catalog.json').miniDiaries[0]);
  render(<Catalog/>);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByRole('link',{name:/miniChooseTrip/}).getAttribute('href')).toBe('/books/belarus-by-the-water');
});

it('keeps museum passports distinct and combines their theme with the country filter',()=>{
  const passport=require('../../services/book/readyBooks/museumPassportFixture').museumPassportFixture();
  museumPassports.push(passport);books.push(publishedFixture());
  render(<Catalog/>);
  expect(screen.getByRole('region',{name:'museumCatalogTitle'})).toBeTruthy();
  fireEvent.click(screen.getByRole('radio',{name:'themeMuseums'}));
  expect(screen.getAllByRole('link').map(link=>link.getAttribute('href'))).toEqual([`/books/${passport.slug}?theme=museums`]);
  expect(screen.queryByRole('region',{name:'fullCatalogTitle'})).toBeNull();
  fireEvent.click(screen.getByRole('radio',{name:'countryBY'}));
  expect(screen.getByText('noBooksFor:'+JSON.stringify({conditions:'themeMuseums · countryBY'}))).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getByRole('button',{name:'showThemeAllCountries:'+JSON.stringify({theme:'themeMuseums'})})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'showCountryAllThemes:'+JSON.stringify({country:'countryBY'})}));
  expect(screen.getByRole('radio',{name:'themeAll'})).toHaveProperty('checked',true);
  expect(screen.getByRole('radio',{name:'countryBY'})).toHaveProperty('checked',true);
  expect(screen.getAllByRole('link').map(link=>link.getAttribute('href'))).toEqual(['/books/belarus?country=BY']);
});

it('offers only themes that have something in some country (#3619)',()=>{
  books.push(publishedFixture());
  render(<Catalog/>);
  expect(screen.getAllByRole('radio').filter(radio=>radio.getAttribute('name')==='book-theme').map(radio=>radio.getAttribute('value'))).toEqual(['all','mixed']);
});

describe('filters in the address (#3695)',()=>{
  afterEach(()=>window.history.replaceState(null,'','/'));
  it('restores theme and country from the link after hydration and ignores unknown values',async()=>{
    series.push(...require('@/data/travelBooks/series/catalog.json').series.map((item:any)=>({...item,status:'planned'})));
    books.push(publishedFixture());
    window.history.replaceState(null,'','/books?theme=castles&country=pl&utm_source=x');
    render(<Catalog/>);
    expect(await screen.findByRole('radio',{name:'themeCastles',checked:true})).toBeTruthy();
    expect(screen.getByRole('radio',{name:'countryPL'})).toHaveProperty('checked',true);
    expect(screen.getByRole('heading',{name:'Замки Польши'})).toBeTruthy();
  });
  it('applies a valid condition of the link and drops a theme that is not offered',async()=>{
    books.push(publishedFixture());
    // `museums` has nothing in any country here, so it is not a filter; the valid country still applies.
    window.history.replaceState(null,'','/books?theme=museums&country=PL');
    render(<Catalog/>);
    expect(await screen.findByRole('radio',{name:'countryPL',checked:true})).toBeTruthy();
    expect(screen.getByRole('radio',{name:'themeAll'})).toHaveProperty('checked',true);
    expect(screen.queryByRole('radio',{name:'themeMuseums'})).toBeNull();
  });
  it('writes the choice with replaceState, keeps foreign keys and clears it on reset',()=>{
    books.push(publishedFixture());
    window.history.replaceState(null,'','/books?utm_source=x#books-choose');
    const length=window.history.length;
    render(<Catalog/>);
    fireEvent.click(screen.getByRole('radio',{name:'countryBY'}));
    fireEvent.click(screen.getByRole('radio',{name:'themeMixed'}));
    expect(window.location.pathname+window.location.search+window.location.hash).toBe('/books?utm_source=x&country=BY&theme=mixed#books-choose');
    fireEvent.click(screen.getByRole('radio',{name:'themeAll'}));
    fireEvent.click(screen.getByRole('radio',{name:'countryAll'}));
    expect(window.location.search).toBe('?utm_source=x');
    expect(window.history.length).toBe(length);
  });
});

describe('catalogue details and contextual return (#3812, #3813)',()=>{
  afterEach(()=>window.history.replaceState(null,'','/'));

  it('names each of the four individual book links in every locale while keeping plain targets',()=>{
    series.push(...require('@/data/travelBooks/series/catalog.json').series);
    const base=publishedFixture();
    const volumes=['belarus-quests-1','poland-quests-1'] as const;
    const editions=[
      {...thematicPublished('castles-pl'),slug:'poland-castles',id:'poland-castles-memory',title:'Замки Польши'},
      {...thematicPublished('mountains-pl'),slug:'poland-mountains',id:'poland-mountains-memory',title:'Горы Польши'},
      ...volumes.map((slug,index)=>({
        ...base,kind:'quests' as const,slug,id:slug,country:index===0?'BY' as const:'PL' as const,
        seriesId:index===0?'belarus-quests':'poland-quests',volume:1,title:index===0?'Беларусь. Квесты, часть 1':'Польша. Квесты, часть 1',
      })),
    ];
    books.push(...editions);
    const view=render(<Catalog/>);
    for(const locale of ['ru','be','uk','pl','en'] as const){
      mockExploreLocale=locale;
      view.rerender(<Catalog/>);
      const action=getFixedTranslator(locale)('books:explore');
      for(const {slug,title} of editions){
        const link=screen.getByRole('link',{name:`${action} ${title}`});
        expect(link.getAttribute('href')).toBe(`/books/${slug}`);
        expect(link.textContent).toContain(action);
        expect(link.textContent).not.toContain(title);
      }
      expect(screen.queryByRole('link',{name:action})).toBeNull();
    }
  });

  it('passes only the selected book filters on a real link, including after loading a filtered address',()=>{
    series.push(...require('@/data/travelBooks/series/catalog.json').series);
    const book={...thematicPublished('castles-pl'),slug:'poland-castles',id:'poland-castles-memory',title:'Замки Польши'};
    books.push(book);
    window.history.replaceState(null,'','/books?theme=castles&country=PL&utm_source=example#books-choose');
    render(<Catalog/>);
    expect(screen.getByRole('link',{name:'explore Замки Польши'}).getAttribute('href')).toBe('/books/poland-castles?theme=castles&country=PL');
    expect(catalogueReturnHref({theme:'castles',country:'PL'})).toBe('/books?theme=castles&country=PL');
    expect(catalogueReturnHref({theme:'https://other.invalid/',country:['BY','PL']})).toBe('/books');
    expect(catalogueReturnHref({theme:'all',country:'all'})).toBe('/books');
  });
});
