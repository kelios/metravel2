import React from 'react';
import {render,fireEvent,screen} from '@testing-library/react';
import ReadyBookPreview from '@/components/books/preview/ReadyBookPreview.web';
import {makeBookPageLink,parseBookPageLink} from '@/services/book/readyBooks/pageLink';
import {readBookReadingPosition,saveBookReadingPosition} from '@/services/book/readyBooks/readingPosition';
import {publishedFixture} from '../../services/book/readyBooks/publicationFixtures';
jest.mock('@/components/ui/Button',()=>({__esModule:true,default:jest.requireActual<typeof import('react')>('react').forwardRef<HTMLButtonElement,{label:string;onPress:()=>void;disabled?:boolean}>(({label,onPress,disabled},ref)=><button ref={ref} disabled={disabled} onClick={onPress}>{label}</button>)}));
jest.mock('@/components/books/bookCopy',()=>({useBookCopy:()=>((key:string,params?:Record<string,string>)=>key==='previewAtStop'&&params?`${params.title}:${params.page}`:key==='previewPageRange'&&params?`${params.min}–${params.max}`:key)}));
beforeEach(()=>{Object.defineProperty(window,'matchMedia',{configurable:true,value:()=>({matches:false,addEventListener:jest.fn(),removeEventListener:jest.fn()})});});
describe('preview interaction',()=>{
  it('changes page, retries the same page, preserves page when zooming and closes by Escape',()=>{
    const book=publishedFixture(),close=jest.fn();
    render(<ReadyBookPreview book={book} profileId="pocket-150x100" onClose={close}/>);
    const page=screen.getByRole('spinbutton');fireEvent.change(page,{target:{value:'6'}});
    const image=screen.getByRole('img',{hidden:true});expect(image.getAttribute('src')).toBe(book.preview.find(p=>p.component==='body'&&p.profileId==='pocket-150x100')!.pages[5].uri);
    fireEvent.error(image);fireEvent.click(screen.getByText('retry'));expect((page as HTMLInputElement).value).toBe('6');
    fireEvent.change(screen.getByLabelText('zoom'),{target:{value:'2'}});expect((page as HTMLInputElement).value).toBe('6');
    fireEvent.change(screen.getByRole('combobox',{name:'previewSection'}),{target:{value:'cover'}});
    expect((page as HTMLInputElement).value).toBe('1');
    fireEvent.change(page,{target:{value:'3'}});
    fireEvent.change(screen.getByRole('combobox',{name:'previewSection'}),{target:{value:'body'}});
    expect((page as HTMLInputElement).value).toBe('6');
    fireEvent.change(screen.getByRole('combobox',{name:'previewSection'}),{target:{value:'cover'}});
    expect((page as HTMLInputElement).value).toBe('3');
    fireEvent.keyDown(screen.getByRole('region',{name:'preview'}),{key:'Escape'});expect(close).toHaveBeenCalledTimes(1);
  });
});

it('loads only the current page and reaches the real final folio beyond page 56',()=>{
  const book=publishedFixture();
  render(<ReadyBookPreview book={book} profileId="pocket-150x100" onClose={jest.fn()}/>);
  expect(screen.getAllByRole('img',{hidden:true})).toHaveLength(1);
  const page=screen.getByRole('spinbutton');
  expect(page.getAttribute('max')).toBe(String(book.bodyPageCount));
  expect(book.bodyPageCount).toBeGreaterThan(56);
  fireEvent.change(page,{target:{value:String(book.bodyPageCount)}});
  const image=screen.getByRole('img',{hidden:true});
  const body=book.preview.find(p=>p.component==='body'&&p.profileId==='pocket-150x100')!;
  expect(image.getAttribute('src')).toBe(body.pages[book.bodyPageCount-1].uri);
  expect((screen.getByRole('button',{name:'next'}) as HTMLButtonElement).disabled).toBe(true);
});
it.each([[false,'click'],[true,'click'],[false,'arrow'],[true,'arrow']] as const)('keeps focus inside preview when Next disables (spread %s, %s)',(spread, action)=>{
  Object.defineProperty(window,'matchMedia',{configurable:true,value:()=>({matches:spread,addEventListener:jest.fn(),removeEventListener:jest.fn()})});
  const book=publishedFixture();
  render(<ReadyBookPreview book={book} profileId="pocket-150x100" onClose={jest.fn()}/>);
  const page=screen.getByRole('spinbutton') as HTMLInputElement;
  fireEvent.change(page,{target:{value:String(book.bodyPageCount-1)}});
  const next=screen.getByRole('button',{name:'next'}) as HTMLButtonElement;
  next.focus();
  const matches=next.matches.bind(next);
  jest.spyOn(next,'matches').mockImplementation(selector=>selector===':focus-visible'||matches(selector));
  const moveFocus=jest.spyOn(page,'focus');
  if(action==='arrow')fireEvent.keyDown(next,{key:'ArrowRight'});
  else fireEvent.click(next);
  expect(page.value).toBe(String(book.bodyPageCount));
  expect(next.disabled).toBe(true);
  expect(moveFocus).toHaveBeenCalledWith({preventScroll:true});
  expect(document.activeElement).toBe(page);
  expect(screen.getByText('contents',{selector:'summary'})).toBeTruthy();
});

it('opens at most two images on desktop and keeps keyboard focus in the preview after retry',()=>{
  Object.defineProperty(window,'matchMedia',{configurable:true,value:()=>({matches:true,addEventListener:jest.fn(),removeEventListener:jest.fn()})});
  render(<ReadyBookPreview book={publishedFixture()} profileId="album-a5" onClose={jest.fn()}/>);
  fireEvent.change(screen.getByRole('spinbutton'),{target:{value:'6'}});
  expect(screen.getAllByRole('img',{hidden:true})).toHaveLength(2);
  fireEvent.error(screen.getAllByRole('img',{hidden:true})[0]);
  fireEvent.click(screen.getByRole('button',{name:'retry'}));
  expect(document.activeElement?.classList.contains('ready-books-paper')).toBe(true);
  fireEvent.keyDown(document.activeElement!,{key:'ArrowRight'});
  expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('8');
});

it('opens the selected contents folio and returns keyboard focus to the preview heading',()=>{
  const book=publishedFixture(),stop=book.stops[book.stops.length-1];
  render(<ReadyBookPreview book={book} profileId="album-a5" onClose={jest.fn()}/>);
  fireEvent.click(screen.getByText('contents',{selector:'summary'}));
  fireEvent.click(screen.getByRole('button',{name:String(stop.page)+' · '+stop.title}));
  expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe(String(stop.page));
  expect(document.activeElement).toBe(screen.getByRole('heading',{name:'preview'}));
});

it('opens the body on the page of a linked place and names it (#3617)',()=>{
  const book=publishedFixture();
  const stop=book.stops[3];
  render(<ReadyBookPreview book={book} profileId="pocket-150x100" stop={stop} onClose={jest.fn()}/>);
  expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe(String(stop.page));
  expect(screen.getByRole('combobox',{name:'previewSection'})).toHaveProperty('value','body');
  const body=book.preview.find(p=>p.component==='body'&&p.profileId==='pocket-150x100')!;
  expect(screen.getByRole('img',{hidden:true}).getAttribute('src')).toBe(body.pages[stop.page-1].uri);
  // The place name keeps the book language inside the UI caption.
  const name=screen.getByText(stop.title,{selector:'span'});
  expect(name.getAttribute('lang')).toBe(book.contentLocale);
  expect(name.parentElement?.textContent).toBe(`${stop.title}:${stop.page}`);
});

it('keeps focus, draft and current folio when a page number is invalid',()=>{
  const book=publishedFixture(),stop=book.stops[3];
  render(<ReadyBookPreview book={book} profileId="pocket-150x100" stop={stop} onClose={jest.fn()}/>);
  const input=screen.getByRole('spinbutton') as HTMLInputElement;
  const image=()=>screen.getByRole('img',{hidden:true}).getAttribute('src');
  const original=image();
  input.focus();
  for(const value of ['999','0','6.5','']){
    fireEvent.change(input,{target:{value}});
    fireEvent.keyDown(input,{key:'Enter'});
    expect(input.value).toBe(value);
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const hint=document.getElementById(input.getAttribute('aria-describedby')!);
    expect(hint?.getAttribute('role')).toBe('status');
    expect(hint?.textContent).toBe('1–'+book.bodyPageCount);
    expect(image()).toBe(original);
  }
  fireEvent.change(input,{target:{value:String(book.bodyPageCount)}});
  expect(input.getAttribute('aria-invalid')).toBeNull();
  expect(input.getAttribute('aria-describedby')).toBeNull();
  expect(image()).not.toBe(original);
  expect(document.activeElement).toBe(input);
});

it('names only the enlarged scroll area and lets its arrow keys scroll without changing page',()=>{
  const close=jest.fn();
  render(<ReadyBookPreview book={publishedFixture()} profileId="album-a5" onClose={close}/>);
  const viewport=()=>screen.queryByRole('region',{name:'previewEnlargedPage'});
  expect(viewport()).toBeNull();
  fireEvent.change(screen.getByLabelText('zoom'),{target:{value:'2'}});
  const region=viewport()!;
  expect(region.tabIndex).toBe(0);
  expect(document.getElementById(region.getAttribute('aria-describedby')!)?.textContent).toBe('previewZoomScrollHint');
  region.focus();
  expect(fireEvent.keyDown(region,{key:'ArrowRight'})).toBe(true);
  expect(fireEvent.keyDown(region,{key:'ArrowLeft'})).toBe(true);
  expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('1');
  fireEvent.keyDown(region,{key:'Escape'});
  expect(close).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('zoom'),{target:{value:'1'}});
  expect(viewport()).toBeNull();
});

it('remembers only by consent, restores exact edition and part, preserves explicit stop and resets (#4612)',()=>{
  localStorage.clear();const book=publishedFixture(),profileId='album-a5';
  let ui=render(<ReadyBookPreview book={book} profileId={profileId} onClose={jest.fn()}/>);
  fireEvent.change(screen.getByRole('spinbutton'),{target:{value:'13'}});
  expect(localStorage.length).toBe(0);
  fireEvent.click(screen.getByRole('checkbox',{name:'rememberPage'}));
  fireEvent.change(screen.getByRole('combobox',{name:'previewSection'}),{target:{value:'cover'}});
  fireEvent.change(screen.getByRole('spinbutton'),{target:{value:'3'}});ui.unmount();
  ui=render(<ReadyBookPreview book={book} profileId={profileId} onClose={jest.fn()}/>);
  expect(screen.getByRole('combobox',{name:'previewSection'})).toHaveProperty('value','cover');
  expect(screen.getByRole('spinbutton')).toHaveProperty('value','3');
  fireEvent.change(screen.getByRole('combobox',{name:'previewSection'}),{target:{value:'body'}});
  expect(screen.getByRole('spinbutton')).toHaveProperty('value','13');ui.unmount();
  const stop=book.stops[0];ui=render(<ReadyBookPreview book={book} profileId={profileId} stop={stop} onClose={jest.fn()}/>);
  expect(screen.getByRole('spinbutton')).toHaveProperty('value',String(stop.page));ui.unmount();
  ui=render(<ReadyBookPreview book={book} profileId={profileId} onClose={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button',{name:'startFirstPage'}));expect(screen.getByRole('spinbutton')).toHaveProperty('value','1');
  fireEvent.click(screen.getByRole('checkbox',{name:'rememberPage'}));expect(localStorage.length).toBe(0);ui.unmount();localStorage.clear();
});

it('does not restore a position to a different profile or published revision',()=>{
  localStorage.clear();const book=publishedFixture();
  expect(saveBookReadingPosition(book,'album-a5',{component:'body',body:13,cover:1})).toBe(true);
  expect(readBookReadingPosition(book,'pocket-150x100')).toBeNull();
  const republished=(revision:string)=>({...book,revision,preview:book.preview.map(p=>({...p,revision}))});
  expect(readBookReadingPosition(republished('different-revision'),'album-a5')).toBeNull();
  // A page text layer changes no page, so the saved place survives it.
  expect(readBookReadingPosition(republished(book.revision+'.text.0123456789ab'),'album-a5')).toEqual({component:'body',body:13,cover:1});
  localStorage.clear();
});

it('shares a clean canonical page link, rejects malformed links and honors it before resume (#4613)',()=>{
  localStorage.clear();const book=publishedFixture(),profileId='album-a5';
  const url=new URL(makeBookPageLink(book,profileId,{component:'body',page:13}));
  expect(url.pathname).toBe(`/books/${book.slug}`);
  const parse=(page:unknown,part:unknown='body',rev:unknown=book.revision)=>parseBookPageLink(book,profileId,part,page,rev);
  expect(parse(url.searchParams.get('page'),url.searchParams.get('part'),url.searchParams.get('rev'))).toEqual({component:'body',page:13});
  expect(parse('13','body',book.revision+'.text.0123456789ab')).toEqual({component:'body',page:13});
  for(const value of ['0','6.5','13x','99999999999999999999',['13']])expect(parse(value)).toBeNull();
  expect(parse('13','unknown')).toBeNull();expect(parse('13','body','other')).toBeNull();
  saveBookReadingPosition(book,profileId,{component:'cover',body:3,cover:2});
  const ui=render(<ReadyBookPreview book={book} profileId={profileId} position={{component:'body',page:13}} onClose={jest.fn()}/>);
  expect(screen.getByRole('spinbutton')).toHaveProperty('value','13');
  expect(screen.getByRole('combobox',{name:'previewSection'})).toHaveProperty('value','body');
  ui.unmount();localStorage.clear();
});
