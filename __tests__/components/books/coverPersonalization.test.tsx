import React from 'react';
import {act,fireEvent,render,screen} from '@testing-library/react';
import Editor from '@/components/books/cover/CoverPersonalizationEditor.web';
import {createPersonalizedCoverBlob} from '@/services/book/readyBooks/coverPersonalization';
import {CoverTextError} from '@/services/book/readyBooks/coverText';
import {downloadBlobOnWeb} from '@/utils/downloadUrlOnWeb';
import {dispatchWebWindow} from '@/utils/externalLinks';
import {trackReadyBookEvent} from '@/utils/growthFunnelAnalytics';
import {publishedFixture} from '../../services/book/readyBooks/publicationFixtures';
import {coverClientFixture} from '../../services/book/readyBooks/coverClientFixtures';
import {legacyCoverPresets} from '../../services/book/readyBooks/coverCopyFixture';
import {coverPersonalizationSchema} from '@/services/book/readyBooks/publication';

let mockBookFocused=true;
jest.mock('expo-router',()=>({
  useFocusEffect:(callback:()=>void|(()=>void))=>{
    const {useEffect}=require('react');
    const focused=mockBookFocused;
    useEffect(()=>focused?callback():undefined,[callback,focused]);
  },
}));

jest.mock('@expo/vector-icons/Feather',()=>({__esModule:true,default:()=>null}));
jest.mock('@/components/ui/Button',()=>({__esModule:true,default:require('react').forwardRef(({label,onPress,disabled}:any,ref:any)=><button ref={ref} disabled={disabled} onClick={onPress}>{label}</button>)}));
jest.mock('@/i18n/LocaleProvider',()=>({useTranslation:()=>({t:(key:string,params?:Record<string,string>)=>key.replace(/^books:/,'')+(params?.spine?` ${params.width}×${params.height}/${params.spine}`:''),ready:true})}));
let mockLocale='ru';
jest.mock('@/i18n',()=>({...jest.requireActual('@/i18n'),getActiveLocale:()=>mockLocale}));
jest.mock('@/services/book/readyBooks/coverPersonalization',()=>({...jest.requireActual('@/services/book/readyBooks/coverPersonalization'),createPersonalizedCoverBlob:jest.fn()}));
jest.mock('@/utils/downloadUrlOnWeb',()=>({downloadBlobOnWeb:jest.fn()}));
jest.mock('@/utils/externalLinks',()=>({dispatchWebWindow:jest.fn()}));
jest.mock('@/utils/growthFunnelAnalytics',()=>({trackReadyBookEvent:jest.fn()}));

const originalCreate=Object.getOwnPropertyDescriptor(URL,'createObjectURL');
const originalRevoke=Object.getOwnPropertyDescriptor(URL,'revokeObjectURL');
const originalFetch=global.fetch;
let urlCounter=0;
beforeEach(()=>{
  mockBookFocused=true;
  mockLocale='ru';
  jest.clearAllMocks();
  jest.mocked(createPersonalizedCoverBlob).mockReset().mockResolvedValue(new Blob(['my-pdf'],{type:'application/pdf'}));
  jest.mocked(downloadBlobOnWeb).mockReturnValue(true);
  jest.mocked(dispatchWebWindow).mockReturnValue(true);
  Object.defineProperty(URL,'createObjectURL',{configurable:true,value:jest.fn(()=>`blob:personal-cover-${++urlCounter}`)});
  Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:jest.fn()});
  global.fetch=jest.fn();
});
afterAll(()=>{
  if(originalCreate)Object.defineProperty(URL,'createObjectURL',originalCreate);else Reflect.deleteProperty(URL,'createObjectURL');
  if(originalRevoke)Object.defineProperty(URL,'revokeObjectURL',originalRevoke);else Reflect.deleteProperty(URL,'revokeObjectURL');
  global.fetch=originalFetch;
});
async function ownTitle(text:string) {
  await act(async()=>{
    fireEvent.click(screen.getByRole('radio',{name:'coverOwnText'}));
    fireEvent.change(screen.getByRole('textbox'),{target:{value:text}});
  });
}
function deferred<T>() {
  let resolve!:(result:T)=>void;
  const promise=new Promise<T>(finish=>{resolve=finish;});
  return {promise,resolve};
}
it('leaves historical editions unchanged and never generates on mount or typing',async()=>{
  const historical=publishedFixture();
  delete historical.coverPersonalization;
  const {rerender}=render(<Editor book={historical} profileId="pocket-150x100"/>);
  expect(screen.queryByRole('heading')).toBeNull();
  const {book}=coverClientFixture();
  rerender(<Editor book={book} profileId="pocket-150x100"/>);
  expect(screen.getAllByRole('radio')).toHaveLength(book.coverPersonalization!.presets.length+1);
  expect((screen.getByRole('radio',{name:book.coverPersonalization!.presets[0].text}) as HTMLInputElement).checked).toBe(true);
  expect(screen.getAllByRole('option').map(option=>(option as HTMLOptionElement).value)).toEqual(['read','print-shop','home-rings']);
  await ownTitle('Личный заголовок');
  expect(screen.getByRole('textbox').classList.contains('ym-disable-keys')).toBe(true);
  expect(screen.getByRole('textbox').classList.contains('ym-hide-content')).toBe(true);
  expect(createPersonalizedCoverBlob).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
it('offers the sewn wrap for A5 only, names its size and falls back when the size changes (#4674)',async()=>{
  const {book}=coverClientFixture(),blob=new Blob(['sewn-pdf'],{type:'application/pdf'});
  jest.mocked(createPersonalizedCoverBlob).mockResolvedValue(blob);
  const {rerender}=render(<Editor book={book} profileId="album-a5"/>);
  const options=()=>screen.getAllByRole('option').map(option=>(option as HTMLOptionElement).value);
  expect(options()).toEqual(['read','print-shop','home-rings','home-sewn']);
  expect(screen.queryByText(/^coverSewnHint/)).toBeNull();
  await ownTitle('Мой дневник');
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'home-sewn'}});
  const spine=Math.ceil(1+book.artifacts.find(file=>file.purpose==='home-sewn')!.pageCount*.125);
  const hint=screen.getByText(`coverSewnHint ${296+spine}×210/${spine}`);
  expect(screen.getByRole('combobox').getAttribute('aria-describedby')).toBe(hint.id);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  expect(createPersonalizedCoverBlob).toHaveBeenLastCalledWith(expect.objectContaining({profileId:'album-a5',mode:'home-sewn',text:'Мой дневник'}));
  fireEvent.click(screen.getByRole('button',{name:'coverDownloadPdf'}));
  expect(downloadBlobOnWeb).toHaveBeenCalledWith(blob,`${book.slug}-${book.revision}-album-a5-home-sewn-personal-cover.pdf`);
  expect(trackReadyBookEvent).toHaveBeenCalledWith('ReadyBookCoverDownloaded',book,expect.any(String),{profileId:'album-a5',artifactPurpose:'home-sewn'});
  rerender(<Editor book={book} profileId="pocket-150x100"/>);
  expect(options()).toEqual(['read','print-shop','home-rings']);
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('read');
  expect(screen.queryByText(/^coverSewnHint/)).toBeNull();
  expect(screen.queryByRole('button',{name:'coverDownloadPdf'})).toBeNull();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  expect(createPersonalizedCoverBlob).toHaveBeenLastCalledWith(expect.objectContaining({profileId:'pocket-150x100',mode:'read'}));
});
it('previews and downloads the same generated Blob and revokes it when text changes',async()=>{
  const {book}=coverClientFixture(),blob=new Blob(['personal-pdf'],{type:'application/pdf'});
  jest.mocked(createPersonalizedCoverBlob).mockResolvedValue(blob);
  const storage=jest.spyOn(Storage.prototype,'setItem');
  try {
    const {unmount}=render(<Editor book={book} profileId="album-a5"/>);
    await ownTitle('Личный заголовок Łódź');
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
    expect(createPersonalizedCoverBlob).toHaveBeenCalledWith(expect.objectContaining({book,profileId:'album-a5',mode:'read',text:'Личный заголовок Łódź'}));
    const url=jest.mocked(URL.createObjectURL).mock.results[0].value;
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    fireEvent.click(screen.getByRole('button',{name:'coverPreviewPdf'}));
    expect(dispatchWebWindow).toHaveBeenCalledWith(url,{windowFeatures:'noopener,noreferrer'});
    expect(screen.queryByText('coverPreviewHelp')).toBeNull();
    jest.mocked(dispatchWebWindow).mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button',{name:'coverPreviewPdf'}));
    expect(screen.getByText('coverPreviewHelp')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'coverPreviewPdf'}));
    expect(screen.queryByText('coverPreviewHelp')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'coverDownloadPdf'}));
    expect(downloadBlobOnWeb).toHaveBeenCalledWith(blob,`${book.slug}-${book.revision}-album-a5-read-personal-cover.pdf`);
    // The saved cover is measured by edition, size and file kind only, never by its inscription (#2951).
    expect(trackReadyBookEvent).toHaveBeenCalledWith('ReadyBookCoverDownloaded',book,expect.any(String),{profileId:'album-a5',artifactPurpose:'read'});
    expect(storage).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox'),{target:{value:'Другой заголовок'}});
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
    expect(screen.queryByRole('button',{name:'coverDownloadPdf'})).toBeNull();
    unmount();
  } finally {storage.mockRestore();}
});
it('discards an older generation after a profile change even when the producer ignores cancellation',async()=>{
  const {book}=coverClientFixture(),old=deferred<Blob>();
  jest.mocked(createPersonalizedCoverBlob).mockReturnValueOnce(old.promise);
  const {rerender}=render(<Editor book={book} profileId="pocket-150x100"/>);
  fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));
  const signal=jest.mocked(createPersonalizedCoverBlob).mock.calls[0][0].signal!;
  rerender(<Editor book={book} profileId="album-a5"/>);
  expect(signal.aborted).toBe(true);
  await act(async()=>{old.resolve(new Blob(['stale']));});
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(screen.queryByRole('button',{name:'coverDownloadPdf'})).toBeNull();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  expect(jest.mocked(createPersonalizedCoverBlob).mock.calls[1][0].profileId).toBe('album-a5');
  expect(screen.getByRole('button',{name:'coverDownloadPdf'})).toBeTruthy();
  const url=jest.mocked(URL.createObjectURL).mock.results[0].value;
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'home-rings'}});
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
  expect(screen.queryByRole('button',{name:'coverDownloadPdf'})).toBeNull();
});
it('keeps the selected text and output on error/retry and never downloads a standard fallback',async()=>{
  const {book}=coverClientFixture();
  jest.mocked(createPersonalizedCoverBlob).mockRejectedValueOnce(new CoverTextError('COVER_TEXT_OVERFLOW'));
  render(<Editor book={book} profileId="album-a5"/>);
  await ownTitle('Мой личный дневник');
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'print-shop'}});
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  expect(screen.getByRole('alert').textContent).toBe('coverErrorOverflow');
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Мой личный дневник');
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('print-shop');
  expect(downloadBlobOnWeb).not.toHaveBeenCalled();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'retry'}));});
  expect(jest.mocked(createPersonalizedCoverBlob).mock.calls[1][0]).toMatchObject({text:'Мой личный дневник',mode:'print-shop'});
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('button',{name:'coverDownloadPdf'})).toBeTruthy();
});
it('moves focus to the field and links the error when the own text is empty (#3675)',async()=>{
  const {book}=coverClientFixture();
  jest.mocked(createPersonalizedCoverBlob).mockRejectedValueOnce(new CoverTextError('COVER_TEXT_EMPTY'));
  render(<Editor book={book} profileId="album-a5"/>);
  await ownTitle('   ');
  const field=screen.getByRole('textbox');
  expect(field.getAttribute('aria-invalid')).toBeNull();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  const alert=screen.getByRole('alert');
  expect(alert.textContent).toBe('coverErrorEmpty');
  expect(document.activeElement).toBe(field);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(alert.id);
  // A fix clears the error and the invalid state; the keyboard stays in the field.
  fireEvent.change(field,{target:{value:'Мой дневник'}});
  expect(screen.queryByRole('alert')).toBeNull();
  expect(field.getAttribute('aria-invalid')).toBeNull();
  expect(field.getAttribute('aria-describedby')).not.toContain('error');
});
it('detects an unsupported glyph before generation and preserves Polish diacritics after removal (#4183)',async()=>{
  const {book}=coverClientFixture();
  mockLocale='pl';
  render(<Editor book={book} profileId="album-a5"/>);
  const supported='Łódź i Żółty Szlak';
  await ownTitle(supported+' 🐉');
  const field=screen.getByRole('textbox') as HTMLTextAreaElement;
  const alert=screen.getByRole('alert');
  const generate=screen.getByRole('button',{name:'coverGenerate'}) as HTMLButtonElement;
  expect(alert.textContent).toBe('coverErrorGlyphList');
  expect(field.value).toBe(supported+' 🐉');
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(alert.id);
  expect(generate.disabled).toBe(true);
  fireEvent.click(generate);
  expect(createPersonalizedCoverBlob).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
  fireEvent.change(field,{target:{value:supported}});
  expect(screen.queryByRole('alert')).toBeNull();
  expect(generate.disabled).toBe(false);
  await act(async()=>{fireEvent.click(generate);});
  expect(createPersonalizedCoverBlob).toHaveBeenCalledWith(expect.objectContaining({text:supported}));
  expect(screen.getByRole('button',{name:'coverDownloadPdf'})).toBeTruthy();
});
it('returns focus to the generate button after a successful generation',async()=>{
  const {book}=coverClientFixture();
  render(<Editor book={book} profileId="album-a5"/>);
  await ownTitle('Мой дневник');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  expect(screen.getByRole('button',{name:'coverDownloadPdf'})).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('button',{name:'coverGenerate'}));
});
it('leaves focus in the field when the reader edits the text during a generation',async()=>{
  const {book}=coverClientFixture(),pending=deferred<Blob>();
  jest.mocked(createPersonalizedCoverBlob).mockReturnValueOnce(pending.promise);
  render(<Editor book={book} profileId="album-a5"/>);
  await ownTitle('Мой дневник');
  fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));
  expect(screen.getByRole('button',{name:'coverGenerating'})).toHaveProperty('disabled',true);
  const field=screen.getByRole('textbox');
  field.focus();
  fireEvent.change(field,{target:{value:'Мой дневник 2'}});
  expect(document.activeElement).toBe(field);
  await act(async()=>{pending.resolve(new Blob(['stale']));});
  expect(document.activeElement).toBe(field);
});
it('aborts and revokes private state when the editor unmounts',async()=>{
  const {book}=coverClientFixture();
  const {unmount}=render(<Editor book={book} profileId="album-a5"/>);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  const url=jest.mocked(URL.createObjectURL).mock.results[0].value;
  unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
});

it('releases the private PDF on cached-route blur without unmounting and returns without a stale result',async()=>{
  const {book}=coverClientFixture();
  const {rerender}=render(<Editor book={book} profileId="album-a5"/>);
  await ownTitle('Личный текст до ухода');
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'print-shop'}});
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  const section=screen.getByRole('heading',{name:'coverEditorTitle'}).closest('section');
  const url=jest.mocked(URL.createObjectURL).mock.results[0].value;
  mockBookFocused=false;
  rerender(<Editor book={book} profileId="album-a5"/>);
  expect(screen.getByRole('heading',{name:'coverEditorTitle'}).closest('section')).toBe(section);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
  expect(screen.queryByRole('button',{name:'coverDownloadPdf'})).toBeNull();
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('');
  expect((screen.getByRole('radio',{name:'coverOwnText'}) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('print-shop');
  mockBookFocused=true;
  rerender(<Editor book={book} profileId="album-a5"/>);
  expect(screen.queryByRole('button',{name:'coverDownloadPdf'})).toBeNull();
  expect(screen.queryByRole('button',{name:'coverPreviewPdf'})).toBeNull();
  expect(screen.queryByText('coverReady')).toBeNull();
  expect(createPersonalizedCoverBlob).toHaveBeenCalledTimes(1);
});
it('aborts on blur and ignores its late completion after a new generation starts on the retained screen',async()=>{
  const {book}=coverClientFixture(),old=deferred<Blob>(),fresh=deferred<Blob>();
  jest.mocked(createPersonalizedCoverBlob).mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
  const {rerender}=render(<Editor book={book} profileId="album-a5"/>);
  await ownTitle('Старая личная надпись');
  fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));
  const oldSignal=jest.mocked(createPersonalizedCoverBlob).mock.calls[0][0].signal!;
  mockBookFocused=false;
  rerender(<Editor book={book} profileId="album-a5"/>);
  expect(oldSignal.aborted).toBe(true);
  mockBookFocused=true;
  rerender(<Editor book={book} profileId="album-a5"/>);
  await ownTitle('Новая надпись после возвращения');
  fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));
  const freshSignal=jest.mocked(createPersonalizedCoverBlob).mock.calls[1][0].signal!;
  await act(async()=>{old.resolve(new Blob(['obsolete-pdf']));});
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(freshSignal.aborted).toBe(false);
  expect((screen.getByRole('button',{name:'coverGenerating'}) as HTMLButtonElement).disabled).toBe(true);
  const freshBlob=new Blob(['fresh-private-pdf'],{type:'application/pdf'});
  await act(async()=>{fresh.resolve(freshBlob);});
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  expect(URL.createObjectURL).toHaveBeenCalledWith(freshBlob);
  fireEvent.click(screen.getByRole('button',{name:'coverDownloadPdf'}));
  expect(downloadBlobOnWeb).toHaveBeenCalledWith(freshBlob,`${book.slug}-${book.revision}-album-a5-read-personal-cover.pdf`);
});
it('keeps the draft during focused edits, profile changes and retries without rerunning route cleanup',async()=>{
  const {book}=coverClientFixture();
  const {rerender}=render(<Editor book={book} profileId="pocket-150x100"/>);
  await ownTitle('Черновик остаётся на текущей странице');
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Черновик остаётся на текущей странице');
  rerender(<Editor book={book} profileId="album-a5"/>);
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Черновик остаётся на текущей странице');
  jest.mocked(createPersonalizedCoverBlob).mockRejectedValueOnce(new CoverTextError('COVER_TEXT_OVERFLOW'));
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Черновик остаётся на текущей странице');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'retry'}));});
  expect(jest.mocked(createPersonalizedCoverBlob).mock.calls[1][0]).toMatchObject({text:'Черновик остаётся на текущей странице',profileId:'album-a5'});
});
it('labels the edition inscriptions in the UI language but prints the book-language text (#2946)',async()=>{
  mockLocale='pl';
  const {book}=coverClientFixture();
  render(<Editor book={book} profileId="pocket-150x100"/>);
  const presets=book.coverPersonalization!.presets as {id:string;text:string;translations:{pl:string}}[];
  expect(screen.getAllByRole('radio')).toHaveLength(presets.length+1);
  for(const preset of presets){
    expect(screen.getByText(preset.translations.pl).getAttribute('lang')).toBe('pl');
    expect(screen.getByText(preset.text).getAttribute('lang')).toBe('ru');
  }
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  expect(createPersonalizedCoverBlob).toHaveBeenCalledWith(expect.objectContaining({book,text:presets[0].text}));
});
it('keeps the shared Russian presets of earlier revisions with lang="ru" in any UI language (#2946)',async()=>{
  mockLocale='en';
  const {book}=coverClientFixture();
  book.coverPersonalization=coverPersonalizationSchema.parse({...book.coverPersonalization,...legacyCoverPresets});
  render(<Editor book={book} profileId="pocket-150x100"/>);
  expect(screen.getAllByRole('radio')).toHaveLength(legacyCoverPresets.presets.length+1);
  for(const preset of legacyCoverPresets.presets)expect(screen.getAllByText(preset.text).map(node=>node.getAttribute('lang'))).toEqual(['ru']);
  expect((screen.getByRole('radio',{name:legacyCoverPresets.presets[0].text}) as HTMLInputElement).checked).toBe(true);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'coverGenerate'}));});
  expect(createPersonalizedCoverBlob).toHaveBeenCalledWith(expect.objectContaining({book,text:legacyCoverPresets.presets[0].text}));
});
