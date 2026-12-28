import {buildCanonicalUrl} from '@/utils/seo';
import type {PublishedBook} from './publication';
import {sameEdition} from './editionRevision.cjs';
import {bookPreview} from './preview';
export type BookPageLink={component:'body'|'cover';page:number};
export function parseBookPageLink(book:PublishedBook,profileId:unknown,part:unknown,page:unknown,revision:unknown):BookPageLink|null{
  if(typeof profileId!=='string'||!book.profiles.some(p=>p.id===profileId)||!sameEdition(revision,book.revision)||(part!=='body'&&part!=='cover')||typeof page!=='string'||!/^[1-9]\d*$/.test(page))return null;
  const number=Number(page);return Number.isSafeInteger(number)&&number<=bookPreview(book,profileId,part).pages.length?{component:part,page:number}:null;
}
export function makeBookPageLink(book:PublishedBook,profileId:string,position:BookPageLink):string{
  const url=new URL(buildCanonicalUrl(`/books/${encodeURIComponent(book.slug)}`));
  url.search=new URLSearchParams({profile:profileId,part:position.component,page:String(position.page),rev:book.revision}).toString();
  return url.toString();
}
