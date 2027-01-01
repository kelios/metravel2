import React,{useCallback,useEffect,useId,useRef,useState} from 'react';
import Feather from '@expo/vector-icons/Feather';
import {useFocusEffect} from 'expo-router';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import {DESIGN_TOKENS} from '@/constants/designSystem';
import {formatNumber,getActiveLocale} from '@/i18n';
import {useTranslation} from '@/i18n/LocaleProvider';
import type {PublishedBook} from '@/services/book/readyBooks/publication';
import {coverOutputModes,coverPresetLabel,createPersonalizedCoverBlob,CoverPersonalizationError,type CoverOutputMode} from '@/services/book/readyBooks/coverPersonalization';
import {coverCharacterLabel,CoverTextError,unsupportedCoverCharacters} from '@/services/book/readyBooks/coverText';
import {sewnCoverLayout} from '@/services/book/readyBooks/sewnCover';
import {downloadBlobOnWeb} from '@/utils/downloadUrlOnWeb';
import {dispatchWebWindow} from '@/utils/externalLinks';
import {trackReadyBookEvent} from '@/utils/growthFunnelAnalytics';

type Result = {blob:Blob;url:string;identity:string};
type Request = {controller:AbortController;identity:string};
const MODE_LABEL={read:'books:read','print-shop':'books:shop','home-rings':'books:rings','home-sewn':'books:sewn'} as const;
// Errors the reader fixes in their own text: the field is marked invalid and gets focus (#3675).
const TEXT_ERRORS=new Set(['COVER_TEXT_EMPTY','COVER_TEXT_TOO_LONG','COVER_UNSUPPORTED_GLYPH','COVER_TEXT_OVERFLOW']);

export default function CoverPersonalizationEditor({book,profileId}:{book:PublishedBook;profileId:string}) {
  const {t}=useTranslation();
  const descriptor=book.coverPersonalization;
  const id=useId();
  const [chosen,setSelection]=useState<string|null>(null);
  // Each edition has its own default inscription (#2946); an unknown choice falls back to it.
  const selection=chosen==='custom'||descriptor?.presets.some(preset=>preset.id===chosen)?chosen as string:descriptor?.defaultPresetId??'';
  const [customText,setCustomText]=useState('');
  const [chosenMode,setMode]=useState<CoverOutputMode>('read');
  // The sewn wrap exists for A5 only: another size falls back to the reading cover.
  const modes=coverOutputModes(book,profileId);
  const mode=modes.includes(chosenMode)?chosenMode:'read';
  const sewn=mode==='home-sewn'?sewnCoverLayout(book,profileId):null;
  const [result,setResult]=useState<Result|null>(null);
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState<{identity:string;code:string;characters?:readonly string[]}|null>(null);
  const [previewNotice,setPreviewNotice]=useState(false);
  const text=selection==='custom'?customText:descriptor?.presets.find(preset=>preset.id===selection)?.text??'';
  // The identity is private in-memory state, never a URL, DOM attribute or event.
  const identity=JSON.stringify([book.id,book.revision,profileId,mode,selection,text]);
  const currentIdentity=useRef(identity);
  currentIdentity.current=identity;
  const active=useRef<Request|null>(null);
  const currentResult=useRef<Result|null>(null);
  const field=useRef<HTMLTextAreaElement>(null);
  // On web the RN-Web host node is the DOM <button>-role element.
  const generateButton=useRef<React.ElementRef<typeof Button>>(null);
  const focusTarget=useRef<'field'|'button'|null>(null);
  useEffect(()=>{
    if(busy||!focusTarget.current)return;
    const target=focusTarget.current;
    focusTarget.current=null;
    if(target==='field')field.current?.focus();
    else (generateButton.current as unknown as HTMLElement|null)?.focus();
  },[busy,error,result]);
  const release=useCallback((obsoleteIdentity?:string)=>{
    if(active.current&&(!obsoleteIdentity||active.current.identity===obsoleteIdentity)) {
      active.current.controller.abort();
      active.current=null;
    }
    if(currentResult.current&&(!obsoleteIdentity||currentResult.current.identity===obsoleteIdentity)) {
      URL.revokeObjectURL(currentResult.current.url);
      currentResult.current=null;
    }
  },[]);
  useEffect(()=>()=>release(identity),[identity,release]);
  useEffect(()=>()=>release(),[release]);
  // A change of text, size or output cancels the pending focus return: the reader is already elsewhere.
  const invalidate=useCallback(()=>{release();focusTarget.current=null;setResult(null);setBusy(null);setError(null);setPreviewNotice(false);},[release]);
  // Expo can retain this screen after navigation: blur must release private PDF
  // state even when neither the book identity nor the component mount changes.
  useFocusEffect(useCallback(()=>()=>{
    invalidate();
    setCustomText('');
  },[invalidate]));
  const font=descriptor?.font;
  const [coverage,setCoverage]=useState<{font:typeof font;characters:ReadonlySet<number>|null}>();
  useEffect(()=>{
    if(selection!=='custom'||!font)return;
    let cancelled=false;
    void Promise.resolve(import('@/services/book/readyBooks/marckFontAdapter')).then(
      module=>{if(!cancelled)setCoverage({font,characters:module.approvedCoverCharacterSet(font)});},
      ()=>{if(!cancelled)setCoverage({font,characters:null});},
    );
    return()=>{cancelled=true;};
  },[font,selection]);
  const coveragePending=selection==='custom'&&!!font&&coverage?.font!==font;
  const supported=coverage?.font===font?coverage?.characters:null;
  const unsupported=selection==='custom'&&supported?unsupportedCoverCharacters(text.normalize('NFC').trim(),supported):[];
  const glyphWarning=unsupported.length?t('books:coverErrorGlyphList',{characters:unsupported.map(coverCharacterLabel).join(' ')}):null;
  const available=result&&result===currentResult.current&&result.identity===identity?result:null;
  const selectedError=error?.identity===identity?error.code:null;
  const glyphs=error?.identity===identity?error.characters??[]:[];
  const fieldInvalid=selection==='custom'&&(!!glyphWarning||(selectedError!==null&&TEXT_ERRORS.has(selectedError)));
  const errorText=selectedError==='COVER_TEXT_EMPTY'?t('books:coverErrorEmpty'):
    selectedError==='COVER_TEXT_TOO_LONG'?t('books:coverErrorLength'):
    selectedError==='COVER_UNSUPPORTED_GLYPH'?(glyphs.length?t('books:coverErrorGlyphList',{characters:glyphs.map(coverCharacterLabel).join(' ')}):t('books:coverErrorGlyph')):
    selectedError==='COVER_TEXT_OVERFLOW'?t('books:coverErrorOverflow'):
    selectedError==='COVER_MODE_UNAVAILABLE'?t('books:coverErrorMode'):t('books:coverErrorGenerate');
  if(!descriptor)return null;
  const generate=async()=>{
    if(coveragePending||glyphWarning)return;
    invalidate();
    // The button is disabled while the PDF is built, which drops focus to <body>; it comes back here.
    focusTarget.current='button';
    const request={controller:new AbortController(),identity};
    active.current=request;
    setBusy(identity);
    try {
      const blob=await createPersonalizedCoverBlob({book,profileId,mode,text,signal:request.controller.signal});
      if(active.current!==request||request.controller.signal.aborted||currentIdentity.current!==identity)return;
      const next={blob,url:URL.createObjectURL(blob),identity};
      currentResult.current=next;
      setResult(next);
    } catch(caught) {
      if(active.current!==request||request.controller.signal.aborted||currentIdentity.current!==identity)return;
      const code=caught instanceof CoverTextError||caught instanceof CoverPersonalizationError?caught.code:'COVER_GENERATE';
      setError({identity,code,characters:caught instanceof CoverTextError?caught.characters:undefined});
      if(selection==='custom'&&TEXT_ERRORS.has(code))focusTarget.current='field';
    } finally {
      if(active.current===request){active.current=null;setBusy(null);}
    }
  };
  const colors=DESIGN_TOKENS.colors;
  const locale=getActiveLocale();
  const fieldStyle={boxSizing:'border-box',width:'100%',minHeight:44,color:colors.bookPageText,background:colors.bookPageSurfaceMuted,border:`1px solid ${colors.bookPageBorder}`,borderRadius:DESIGN_TOKENS.radii.sm,padding:DESIGN_TOKENS.spacing.sm} as const;
  return <section className="ready-books-note" aria-labelledby={`${id}-title`} style={{background:colors.bookPageSurface,color:colors.bookPageText,borderColor:colors.bookPageBorder}}>
    <h2 id={`${id}-title`}>{t('books:coverEditorTitle')}</h2>
    <p id={`${id}-privacy`}>{t('books:coverPrivate')}</p>
    <fieldset style={{border:0,padding:0,margin:0}}>
      <legend>{t('books:coverTextChoice')}</legend>
      {descriptor.presets.map(preset=>{
        // The label follows the UI locale; the cover itself prints the book-locale text shown beneath it (#2946).
        const label=coverPresetLabel(preset,locale);
        return <label key={preset.id} style={{display:'flex',gap:DESIGN_TOKENS.spacing.sm,alignItems:'flex-start',paddingBlock:DESIGN_TOKENS.spacing.sm,minHeight:44}}>
          <input type="radio" name={`${id}-text`} checked={selection===preset.id} onChange={()=>{invalidate();setSelection(preset.id);}}/>
          <span>
            <span lang={label.lang}>{label.text}</span>
            {label.lang!=='ru'&&<span lang="ru" style={{display:'block',color:colors.bookPageTextMuted,fontSize:DESIGN_TOKENS.typography.sizes.sm}}>{preset.text}</span>}
          </span>
        </label>;
      })}
      <label style={{display:'flex',gap:DESIGN_TOKENS.spacing.sm,alignItems:'center',minHeight:44}}><input type="radio" name={`${id}-text`} checked={selection==='custom'} onChange={()=>{invalidate();setSelection('custom');}}/>{t('books:coverOwnText')}</label>
    </fieldset>
    {selection==='custom'&&<label style={{display:'block'}}>{t('books:coverCustomLabel')}
      <textarea ref={field} className="ym-disable-keys ym-hide-content" value={customText} rows={3} autoComplete="off" spellCheck={false} aria-invalid={fieldInvalid||undefined} aria-describedby={`${fieldInvalid?`${id}-error `:''}${id}-privacy ${id}-count`} style={fieldStyle} onChange={event=>{invalidate();setCustomText(event.target.value);}}/>
      <span id={`${id}-count`}>{t('books:coverCharacterCount',{count:formatNumber(Array.from(customText.normalize('NFC').trim()).length),max:formatNumber(descriptor.maxCharacters)})}</span>
    </label>}
    {glyphWarning&&<p role="alert" id={`${id}-error`}>{glyphWarning}</p>}
    <label style={{display:'block',marginTop:DESIGN_TOKENS.spacing.md}}>{t('books:coverOutput')}
      <select value={mode} style={fieldStyle} aria-describedby={sewn?`${id}-sewn`:undefined} onChange={event=>{invalidate();setMode(event.target.value as CoverOutputMode);}}>{modes.map(value=><option key={value} value={value}>{t(MODE_LABEL[value])}</option>)}</select>
    </label>
    {sewn&&<p id={`${id}-sewn`}>{t('books:coverSewnHint',{width:formatNumber(sewn.widthMm),height:formatNumber(sewn.heightMm),spine:formatNumber(sewn.spineMm)})}</p>}
    <ButtonGroup style={{marginVertical:DESIGN_TOKENS.spacing.md}}>
      <Button ref={generateButton} label={busy===identity?t('books:coverGenerating'):selectedError?t('books:retry'):t('books:coverGenerate')} disabled={busy===identity||coveragePending||!!glyphWarning} icon={<Feather name="type" size={18} color={colors.bookPageAccent}/>} onPress={()=>void generate()}/>
      {available&&<Button label={t('books:coverPreviewPdf')} variant="outline" icon={<Feather name="eye" size={18} color={colors.bookPageAccent}/>} onPress={()=>{
          if(currentIdentity.current===available.identity&&currentResult.current===available)setPreviewNotice(!dispatchWebWindow(available.url,{windowFeatures:'noopener,noreferrer'}));
        }}/>}
      {available&&<Button label={t('books:coverDownloadPdf')} icon={<Feather name="download" size={18} color={colors.bookPageAccent}/>} onPress={()=>{
          if(currentIdentity.current!==available.identity||currentResult.current!==available)return;
          // The cover text is never sent: the event names only the edition, size and file kind (#2951).
          if(downloadBlobOnWeb(available.blob,`${book.slug}-${book.revision}-${profileId}-${mode}-personal-cover.pdf`))trackReadyBookEvent('ReadyBookCoverDownloaded',book,getActiveLocale(),{profileId,artifactPurpose:mode});
          else setError({identity,code:'COVER_GENERATE'});
        }}/>}
    </ButtonGroup>
    {busy===identity&&<p role="status">{t('books:coverGenerating')}</p>}
    {selectedError&&!glyphWarning&&<p role="alert" id={`${id}-error`}>{errorText}</p>}
    {available&&<p role="status">{t('books:coverReady')}</p>}
    {previewNotice&&available&&<p role="status">{t('books:coverPreviewHelp')}</p>}
  </section>;
}
