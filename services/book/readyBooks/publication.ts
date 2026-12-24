import {thematicEvidenceSchema, thematicTheme, hasDuplicateThematicTargets} from '../../../data/travelBooks/schema/thematic.ts';
import {editionIdentity} from './editionFamily.ts';
import {z} from 'zod';
import {MIN_READY_BOOK_STOPS, readyBookBodyPageCount, buildReadyBookPagePlan, padPageCount} from './composition';
import {assetUri, sha256} from '../../../data/travelBooks/schema/manifest';
import {profileId, printProfileSchema} from '../../../data/travelBooks/schema/profiles';
import {buildImpositionPlan} from './imposition';
import {coverTextGeometry, imposedCoverTextGeometry, coverTextColor} from './render/coverGeometry';
import type {PrintProfile} from '../../../types/readyBook';
import {buildQuestBookPagePlan} from './questBooks/composition';
import {bookVisualStyle, type BookVisualStyle} from '../../../data/travelBooks/schema/editorial';
import {miniDiarySchema} from '../../../data/travelBooks/schema/miniDiaries';
import {matchesIdentity,textLayerDescriptorSchema} from './pageTextContract.cjs';
import {museumPassportSchema} from '../../../data/travelBooks/schema/museumPassports';

const page = z.strictObject({number:z.number().int().positive(),uri:assetUri,sha256,bytes:z.number().int().positive(),alt:z.string().min(1)});
const identifier=z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);
const immutableCoverUri=assetUri.refine(uri=>uri.startsWith('https://metravel.by/travel-books/')&&!/[%\\?#\s]/.test(uri)&&uri.slice('https://metravel.by/travel-books/'.length).split('/').every(part=>part&&part!=='.'&&part!=='..'),'Immutable same-origin cover asset required');
const coverTextRegionSchema=z.strictObject({pageIndex:z.literal(0),xMm:z.number().nonnegative(),yMm:z.number().nonnegative(),widthMm:z.number().positive(),heightMm:z.number().positive(),maxFontSizePt:z.number().positive(),minFontSizePt:z.number().positive(),lineHeight:z.number().min(1).max(2),colorHex:z.string().regex(/^#[a-f0-9]{6}$/)});
const coverResource={uri:immutableCoverUri,bytes:z.number().int().positive(),sha256};
const coverText=z.string().min(1).refine(value=>value===value.normalize('NFC').trim()&&Array.from(value).length<=120);
// Revisions up to 02.11.2026 share two fixed inscriptions; they stay readable as published (#2946).
const legacyCoverPresets={schemaVersion:z.literal(1),maxCharacters:z.literal(120),defaultPresetId:z.literal('home-memories'),
  presets:z.array(z.strictObject({id:z.enum(['home-memories','world-memories']),text:coverText})).length(2)};
// Each later edition carries its own 2–5 inscriptions: `text` is printed in the book locale, translations label the UI.
const editionCoverPresets={schemaVersion:z.literal(2),maxCharacters:z.literal(120),defaultPresetId:identifier,
  presets:z.array(z.strictObject({id:identifier,text:coverText,translations:z.strictObject({be:coverText,uk:coverText,pl:coverText,en:coverText})})).min(2).max(5)};
const coverPersonalizationResources={
  font:z.strictObject({...coverResource,bytes:z.number().int().positive().max(2*1024*1024),mime:z.literal('font/ttf'),license:z.strictObject({...coverResource,bytes:z.number().int().positive().max(64*1024),mime:z.literal('text/plain')})}),
  templates:z.array(z.strictObject({...coverResource,bytes:z.number().int().positive().max(20*1024*1024),mime:z.literal('application/pdf'),profileId,mode:z.enum(['read','print-shop','home-rings']),pageCount:z.number().int().positive(),widthMm:z.number().positive(),heightMm:z.number().positive(),textRegion:coverTextRegionSchema})).length(6),
};
export const coverPersonalizationSchema=z.union([
  z.strictObject({...legacyCoverPresets,...coverPersonalizationResources}),
  z.strictObject({...editionCoverPresets,...coverPersonalizationResources}),
]).superRefine((descriptor,ctx)=>{
  const fail=(message:string)=>ctx.addIssue({code:'custom',message});
  if(new Set(descriptor.presets.map(p=>p.id)).size!==descriptor.presets.length)fail('Cover presets must be distinct');
  if(!descriptor.presets.some(p=>p.id===descriptor.defaultPresetId))fail('The default cover preset must belong to the edition');
  if(!descriptor.font.uri.endsWith('.ttf')||!descriptor.font.license.uri.endsWith('.txt'))fail('Full TTF font and plain-text license required');
  if(new Set(descriptor.templates.map(t=>t.profileId+':'+t.mode)).size!==6)fail('Exactly six distinct cover templates required');
  for(const template of descriptor.templates){
    const pocket=template.profileId==='pocket-150x100';
    const profile:PrintProfile={id:template.profileId,widthMm:pocket?150:148,heightMm:pocket?100:210,bleedMm:template.mode==='print-shop'?3:0,safeMm:5,bindingMm:15,binding:'rings'};
    const style=template.textRegion.colorHex===coverTextColor('graphic')?'graphic':undefined;
    const geometry=template.mode==='home-rings'?imposedCoverTextGeometry(profile,buildImpositionPlan({profileId:profile.id,mode:'home-rings',component:'cover',pageCount:4}),style):coverTextGeometry(profile,style);
    if(!template.uri.endsWith('.pdf')||template.pageCount!==(template.mode==='home-rings'?2:4)||Math.abs(template.widthMm-geometry.widthMm)>.001||Math.abs(template.heightMm-geometry.heightMm)>.001||Object.entries(geometry.textRegion).some(([key,value])=>typeof value==='number'?Math.abs(Number(template.textRegion[key as keyof typeof template.textRegion])-value)>.001:template.textRegion[key as keyof typeof template.textRegion]!==value))fail('Cover template geometry differs from the canonical physical layout');
    const r=template.textRegion;
    if(r.xMm+r.widthMm>template.widthMm||r.yMm+r.heightMm>template.heightMm||r.minFontSizePt>r.maxFontSizePt)fail('Cover text region exceeds the actual MediaBox');
  }
});
const coverStyleMatches=(cover:z.infer<typeof coverPersonalizationSchema>,style?:BookVisualStyle)=>cover.templates.every(template=>template.textRegion.colorHex===coverTextColor(style));
/** A standalone template has physical geometry; its edition owns the approved palette. */
export const coverPersonalizationSchemaForStyle=(style?:BookVisualStyle)=>coverPersonalizationSchema.refine(cover=>coverStyleMatches(cover,style),'Cover template palette differs from edition style');
const commonBookSchema = z.strictObject({
  id:identifier,slug:identifier,title:z.string().min(1),country:z.enum(['BY','PL']),
  // Absent on the original watercolor series (#2786); every later visual edition names its style (#2854).
  visualStyle:bookVisualStyle.optional(),
  revision:identifier,contentLocale:z.literal('ru'),status:z.literal('partial'),
  bodyPageCount:z.number().int().positive(),coverPageCount:z.literal(4),stopCount:z.number().int().positive(),coverUri:assetUri,
  missing:z.array(z.enum(['stickers','instructions','print-passport','provider-acceptance','paper-check'])).min(1),
  quality:z.array(z.strictObject({profileId,printReady:z.literal(false),minIllustrationPpi:z.number().positive(),physicalChecks:z.array(z.enum(['image-resolution','provider-acceptance','paper-check'])).min(2)})).length(2),
  profiles:z.array(printProfileSchema).length(2),
  coverPersonalization:coverPersonalizationSchema.optional(),
  printGuidePages:z.array(z.strictObject({...coverResource,profileId,mime:z.literal('text/html'),bytes:z.number().int().positive().max(1024*1024)})).length(2).optional(),
  printDirectory:z.strictObject({...coverResource,mime:z.literal('application/json'),bytes:z.number().int().positive().max(1024*1024)}).optional(),
  artifacts:z.array(z.strictObject({id:identifier,revision:identifier,profileId,purpose:z.enum(['read','home-rings','home-sewn','print-shop','control','stickers','instructions','print-passport']),component:z.enum(['body','cover','stickers','instructions','passport']),variant:z.enum(['color','no-background']).optional(),outputPageMm:z.strictObject({width:z.number().positive(),height:z.number().positive()}).optional(),controlFor:z.enum(['home-rings','home-sewn']).optional(),uri:assetUri,mime:z.literal('application/pdf'),sha256,bytes:z.number().int().positive(),pageCount:z.number().int().positive()})),
  preview:z.array(z.strictObject({revision:z.string(),profileId,component:z.enum(['body','cover']),sourceSha256:sha256,pages:z.array(page),textLayer:textLayerDescriptorSchema.optional()})).length(4),
});
type PhysicalBook = z.infer<typeof commonBookSchema>;

function checkPhysicalPackage(book:PhysicalBook,bodyCount:number,ctx:z.RefinementCtx){
  const fail=(message:string)=>ctx.addIssue({code:'custom',message});
  if(new Set(book.quality.map(q=>q.profileId)).size!==2)fail('Missing per-profile measured quality');
  for(const quality of book.quality){if(new Set(quality.physicalChecks).size!==quality.physicalChecks.length||!quality.physicalChecks.includes('provider-acceptance')||!quality.physicalChecks.includes('paper-check')||(quality.minIllustrationPpi<300)!==quality.physicalChecks.includes('image-resolution'))fail('Physical quality limitations differ from measured artwork');}
  if(new Set(book.profiles.map(p=>p.id)).size!==2) fail('Both physical profiles are required');
  if(new Set(book.artifacts.map(a=>a.id)).size!==book.artifacts.length) fail('Duplicate artifact');
  if(new Set(book.preview.map(p=>p.profileId+':'+p.component)).size!==4) fail('Duplicate preview');
  for(const profile of book.profiles){
    for(const pair of ['read:body','read:cover','home-rings:body','home-rings:cover','print-shop:body','print-shop:cover',...(profile.id==='album-a5'?['home-sewn:body']:[])]){
      if(book.artifacts.filter(a=>a.profileId===profile.id&&a.purpose+':'+a.component===pair).length!==1) fail('Missing or duplicate '+pair);
    }
    for(const home of book.artifacts.filter(a=>a.profileId===profile.id&&(a.purpose==='home-rings'||a.purpose==='home-sewn'))){
      if(book.artifacts.filter(a=>a.profileId===profile.id&&a.purpose==='control'&&a.controlFor===home.purpose&&a.component===home.component).length!==1)fail('Missing or duplicate assembly control');
    }
  }
  const resources=new Map<string,{sha256:string,bytes:number}>();
  const cover=book.coverPersonalization;
  if(cover&&!coverStyleMatches(cover,book.visualStyle))fail('Cover template palette differs from edition style');
  const coverResources=cover?[cover.font,cover.font.license,...cover.templates]:[];
  const printResources=[...(book.printGuidePages??[]),...(book.printDirectory?[book.printDirectory]:[])];
  if(Boolean(book.printGuidePages)!==Boolean(book.printDirectory))fail('Print HTML and directory must be published together');
  if(book.printGuidePages&&(new Set(book.printGuidePages.map(p=>p.profileId)).size!==2||book.printGuidePages.some(p=>!p.uri.endsWith('/'+p.profileId+'/instructions.html'))))fail('Both exact HTML print-guide profiles are required');
  if(book.printDirectory&&!book.printDirectory.uri.endsWith('/providers.json'))fail('Print directory must identify providers.json');
  if(printResources.some(a=>!a.uri.includes('/'+book.id+'/'+book.revision+'/')))fail('Mixed print resource revision');
  for(const a of [...book.artifacts,...book.preview.flatMap(p=>[...p.pages,...(p.textLayer?[p.textLayer]:[])]),...coverResources,...printResources]){
    const prior=resources.get(a.uri);
    if(prior&&(prior.sha256!==a.sha256||prior.bytes!==a.bytes))fail('Conflicting immutable asset metadata');
    resources.set(a.uri,a);
  }
  if(coverResources.some(a=>!a.uri.includes('/'+book.id+'/'+book.revision+'/')))fail('Mixed cover template or font revision');
  for(const a of book.artifacts){
    if(a.revision!==book.revision||!a.uri.includes('/'+book.revision+'/')) fail('Mixed artifact revision');
    const supplemental=['stickers','instructions','print-passport'].includes(a.purpose);
    const count=supplemental?a.pageCount:a.purpose==='control'?a.pageCount:a.purpose==='home-rings'||a.purpose==='home-sewn'?padPageCount(a.component==='body'?bodyCount:4,4)/2:(a.component==='body'?bodyCount:4);
    if(a.purpose==='control'){
      if(a.pageCount<2)fail('Control document needs the physical duplex pair');
      if(!a.controlFor||!book.artifacts.some(home=>home.profileId===a.profileId&&home.purpose===a.controlFor&&home.component===a.component))fail('Control document must identify its exact assembly package');
    }else if(a.controlFor!==undefined)fail('Assembly discriminator belongs only to control documents');
    if(a.pageCount!==count)fail('Incorrect physical-package page count');
    if(supplemental){
      const component={stickers:'stickers',instructions:'instructions','print-passport':'passport'}[a.purpose as 'stickers'|'instructions'|'print-passport'];
      if(a.outputPageMm?.width!==210||a.outputPageMm?.height!==297)fail('Supplement must declare A4 geometry');
      if(a.component!==component)fail('Supplement component differs from purpose');
      if(a.purpose==='stickers'?(a.pageCount!==2||!a.variant):a.variant!==undefined)fail('Supplement variant or sheet count differs');
    }else if(!['body','cover'].includes(a.component)||a.variant!==undefined)fail('Core package has invalid component/variant');
    if(a.purpose==='home-sewn'&&(a.profileId!=='album-a5'||a.component!=='body'))fail('Sewn binding belongs only to the A5 body');
  }
  for(const purpose of ['stickers','instructions','print-passport'] as const){
    const present=book.artifacts.filter(a=>a.purpose===purpose);
    if(book.missing.includes(purpose)!==(present.length===0))fail('Missing list contradicts actual supplements');
    if(present.length){
      const expected=purpose==='stickers'?4:2;
      if(present.length!==expected||new Set(present.map(a=>a.profileId+':'+(a.variant??''))).size!==expected)fail('Incomplete or duplicate supplements');
    }
  }
  for(const p of book.preview){
    const source=book.artifacts.find(a=>a.profileId===p.profileId&&a.component===p.component&&a.purpose==='read');
    const count=p.component==='body'?bodyCount:4;
    if(!source||source.sha256!==p.sourceSha256||p.revision!==book.revision||p.pages.length!==count||p.pages.some((a,i)=>a.number!==i+1||!a.uri.includes('/'+book.revision+'/'))) fail('Preview must match the complete reading PDF');
    if(p.textLayer&&!matchesIdentity(p.textLayer,{bookId:book.id,revision:book.revision,profileId:p.profileId,component:p.component,sourceSha256:p.sourceSha256,pageCount:count}))fail('Text layer must match the exact reading PDF and preview identity');
  }
}

export const publishedPlaceBookSchema = commonBookSchema.extend({
  kind:z.literal('places'),slug:z.string().regex(/^[a-z]+(?:-[a-z]+)*$/),
  layoutVersion:z.union([z.literal(1),z.literal(2)]).default(1),
  stopCount:z.number().int().min(MIN_READY_BOOK_STOPS),
  stops:z.array(z.strictObject({id:identifier,title:z.string().min(1),page:z.number().int().positive(),sourceUrl:z.string().url(),pointId:z.number().int().positive(),sourceTravelId:z.number().int().positive(),authorId:z.literal(1),questId:z.number().int().positive().optional()})).min(MIN_READY_BOOK_STOPS),
}).superRefine((book,ctx)=>{
  const fail=(message:string)=>ctx.addIssue({code:'custom',message});
  const bodyCount=readyBookBodyPageCount(book.stops.length);
  if(book.stopCount!==book.stops.length||book.bodyPageCount!==bodyCount)fail('Composition count differs from selected places');
  if(new Set(book.stops.map(stop=>stop.id)).size!==book.stops.length||new Set(book.stops.map(stop=>stop.pointId)).size!==book.stops.length){fail('Duplicate selected place');return;}
  const destinations=buildReadyBookPagePlan(book).filter(page=>page.kind==='destination');
  if(book.stops.some((stop,index)=>stop.page!==destinations[index]?.number))fail('Contents do not match the revision layout version');
  checkPhysicalPackage(book,bodyCount,ctx);
});

/** Thematic places carry source/target evidence without relaxing legacy exact-point stops. */
export const publishedThematicBookSchema = commonBookSchema.extend({
  kind: z.literal('places'), sourceContract: z.literal('thematic-v1'), seriesId: identifier, theme: thematicTheme,
  slug: z.string().regex(/^[a-z]+(?:-[a-z]+)*$/), layoutVersion: z.literal(2),
  stopCount: z.number().int().min(MIN_READY_BOOK_STOPS),
  stops: z.array(z.strictObject({
    id: identifier, title: z.string().min(1), page: z.number().int().positive(), sourceUrl: z.string().url(),
    sourceTravelId: z.number().int().positive(), authorId: z.literal(1), pointId: z.number().int().positive().optional(),
    thematic: thematicEvidenceSchema,
  })).min(MIN_READY_BOOK_STOPS),
}).superRefine((book, ctx) => {
  const fail = (message: string) => ctx.addIssue({code: 'custom', message});
  const bodyCount = readyBookBodyPageCount(book.stops.length);
  if (book.stopCount !== book.stops.length || book.bodyPageCount !== bodyCount) fail('Composition count differs from selected places');
  if (new Set(book.stops.map(stop => stop.id)).size !== book.stops.length) fail('Duplicate selected place');
  if (hasDuplicateThematicTargets(book.stops.map(stop => stop.thematic.mapTarget))) fail('Duplicate thematic target');
  const destinations = buildReadyBookPagePlan(book).filter(page => page.kind === 'destination');
  book.stops.forEach((stop, index) => {
    const evidence = stop.thematic;
    if (stop.page !== destinations[index]?.number) fail('Contents do not match the revision layout version');
    if (stop.sourceUrl !== evidence.articleUrl || stop.sourceTravelId !== evidence.sourceTravelId) fail('Thematic contents must identify the verified source article');
    if (stop.pointId !== undefined && (evidence.sourceRelation !== 'exact-place' || evidence.mapTarget.kind !== 'published-point' || stop.pointId !== evidence.mapTarget.pointId)) fail('A context source cannot create an exact published point association');
    if ((book.theme === 'mountains' && !evidence.route) || (book.theme === 'castles' && evidence.route)) fail('Mountain entries require complete routes and castle entries cannot carry them');
    if (!evidence.media.placements) fail('Published thematic photographs require measured native placements');
  });
  checkPhysicalPackage(book, bodyCount, ctx);
});

export const publishedQuestBookSchema = commonBookSchema.extend({
  kind:z.literal('quests'),seriesId:identifier,volume:z.number().int().positive(),layoutVersion:z.literal(3),
  endMatterPages:z.array(z.enum(['country-map','answers'])).min(1),
  stops:z.array(z.strictObject({id:identifier,title:z.string().min(1),page:z.number().int().positive(),sourceUrl:z.string().url(),questId:z.number().int().positive(),questSlug:identifier})).min(1),
}).superRefine((book,ctx)=>{
  const fail=(message:string)=>ctx.addIssue({code:'custom',message});
  if(new Set(book.endMatterPages).size!==book.endMatterPages.length)fail('Duplicate ending page');
  if(new Set(book.stops.map(stop=>stop.id)).size!==book.stops.length||new Set(book.stops.map(stop=>stop.questId)).size!==book.stops.length||new Set(book.stops.map(stop=>stop.questSlug)).size!==book.stops.length){fail('Duplicate selected quest');return;}
  for(const stop of book.stops){
    if(stop.id!==stop.questSlug)fail('Quest contents must preserve the exact source ID');
    try{
      const url=new URL(stop.sourceUrl),segments=url.pathname.split('/');
      if(url.origin!=='https://metravel.by'||url.username||url.password||url.search||url.hash||segments.length!==4||segments[1]!=='quests'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(segments[2])||segments[3]!==stop.questSlug)fail('Quest source must identify its exact published route');
    }catch{fail('Quest source must identify its exact published route');}
  }
  const plan=buildQuestBookPagePlan({quests:book.stops.map(stop=>({questId:stop.questSlug}))},{endMatterPages:book.endMatterPages});
  const entries=plan.filter(page=>page.kind==='quest-story');
  if(book.stopCount!==book.stops.length||book.bodyPageCount!==plan.length||book.stops.some((stop,index)=>stop.page!==entries[index]?.number))fail('Quest composition and contents differ');
  checkPhysicalPackage(book,plan.length,ctx);
});

// Legacy immutable JSON has no kind. Normalize before choosing a strict branch.
export const publishedBookSchema=z.preprocess(value=>{
  if(value&&typeof value==='object'&&!Array.isArray(value)&&!('kind' in value))return {...value,kind:'places'};
  return value;
},z.union([publishedPlaceBookSchema,publishedThematicBookSchema,publishedQuestBookSchema]));

export const bookMetadataSchema=z.strictObject({
  kind:z.literal('book-metadata'),bookId:identifier,revision:identifier,
  ...coverResource,mime:z.literal('application/json'),bytes:z.number().int().positive().max(1024*1024),
}).superRefine((asset,ctx)=>{
  if(asset.uri!==`https://metravel.by/travel-books/${asset.bookId}/${asset.revision}/book.json`)ctx.addIssue({code:'custom',message:'Book metadata must identify its exact immutable book revision'});
});

export const publicationSchema=z.strictObject({schemaVersion:z.literal(1),releaseId:z.literal('travel-books-v1'),books:z.array(publishedBookSchema).min(2),bookMetadata:z.array(bookMetadataSchema).optional(),miniDiaries:z.array(miniDiarySchema).optional(),museumPassports:z.array(museumPassportSchema).optional()}).superRefine((value,ctx)=>{
  const editions=[...value.books,...value.miniDiaries??[],...value.museumPassports??[]];
  for(const field of ['id','slug'] as const)if(new Set(editions.map(book=>book[field])).size!==editions.length)ctx.addIssue({code:'custom',message:'Duplicate '+field});
  const identities=value.books.map(editionIdentity);
  if(new Set(identities).size!==identities.length)ctx.addIssue({code:'custom',message:'Duplicate country series volume'});
  for(const country of ['BY','PL'])if(!identities.includes(`places:${country}:country:watercolor`))ctx.addIssue({code:'custom',message:'Missing watercolor edition: '+country});
  if(value.bookMetadata&&(value.bookMetadata.length!==value.books.length||new Set(value.bookMetadata.map(asset=>asset.bookId)).size!==value.books.length||value.bookMetadata.some(asset=>!value.books.some(book=>book.id===asset.bookId&&book.revision===asset.revision))))ctx.addIssue({code:'custom',message:'Book metadata must cover every exact current edition once'});
});
export type PublishedBook=z.infer<typeof publishedBookSchema>;
export type PublishedArtifact=PublishedBook['artifacts'][number];
export type BookMetadataDescriptor=z.infer<typeof bookMetadataSchema>;
export type CoverPersonalization=z.infer<typeof coverPersonalizationSchema>;
export type CoverPreset=CoverPersonalization['presets'][number];
export type CoverTemplate=CoverPersonalization['templates'][number];
export type CoverTextRegion=CoverTemplate['textRegion'];

export {buildReadyBookPagePlan} from './composition';
export {buildQuestBookPagePlan} from './questBooks/composition';
