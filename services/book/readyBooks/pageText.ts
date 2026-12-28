import {fetchVerifiedBookAsset} from './download';
import {bookPreview} from './preview';
import type {PublishedBook} from './publication';
import type {PageTextBlock,PageTextDescriptor,PageTextDocument,PageTextIdentity,PageTextPage} from './pageTextContract.cjs';

export type BookPageText=PageTextPage;
const identity=['bookId','revision','profileId','component','sourceSha256','pageCount'] as const satisfies readonly (keyof PageTextIdentity)[];
const loadedLayers=new Map<string,PageTextDocument>();

/** The published text of these exact preview pages; undefined for an edition without one. */
export function bookPageTextLayer(book:PublishedBook,profileId:string,component:'body'|'cover'):PageTextDescriptor|undefined{
  const preview=bookPreview(book,profileId,component),layer=preview.textLayer;
  if(!layer)return undefined;
  const expected:PageTextIdentity={bookId:book.id,revision:book.revision,profileId:preview.profileId,component,sourceSha256:preview.sourceSha256,pageCount:preview.pages.length};
  // Text of another revision or size must never be shown as the text of these pages.
  return identity.every(key=>layer[key]===expected[key])&&layer.uri===`https://metravel.by/travel-books/${layer.bookId}/${layer.revision}/${layer.profileId}/read-${component}-text-v1.${layer.sha256}.json`?layer:undefined;
}

/**
 * The publisher validates the full schema and `book.json` pins the byte hash, so the browser
 * authenticates the bytes and rejects a document of other pages; Zod stays out of the bundle.
 */
export async function loadBookPageText(layer:PageTextDescriptor,signal?:AbortSignal):Promise<PageTextDocument>{
  const cached=loadedLayers.get(layer.sha256);
  if(cached)return cached;
  const bytes=await fetchVerifiedBookAsset(layer,signal);
  const pageTextDocument=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) as PageTextDocument;
  if(pageTextDocument?.schemaVersion!==1||identity.some(key=>pageTextDocument[key]!==layer[key])||!Array.isArray(pageTextDocument.pages)||
    pageTextDocument.pages.length!==layer.pageCount||pageTextDocument.pages.some((page,index)=>page.number!==index+1))throw new Error('BOOK_PAGE_TEXT_IDENTITY');
  loadedLayers.set(layer.sha256,pageTextDocument);
  return pageTextDocument;
}

/** Neighbouring links of a page read as one list; nothing is reordered. */
export type PageTextPart=Exclude<PageTextBlock,{kind:'link'}>|{kind:'links';links:Extract<PageTextBlock,{kind:'link'}>[]};
export function pageTextParts(blocks:readonly PageTextBlock[]):PageTextPart[]{
  const parts:PageTextPart[]=[];
  for(const block of blocks){
    const last=parts.at(-1);
    if(block.kind!=='link')parts.push(block);
    else if(last?.kind==='links')last.links.push(block);
    else parts.push({kind:'links',links:[block]});
  }
  return parts;
}
