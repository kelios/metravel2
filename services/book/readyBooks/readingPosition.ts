import {sameEdition} from './editionRevision.cjs';
import {bookPreview} from './preview';
import type {PublishedBook} from './publication';
export type BookReadingPosition={component:'body'|'cover';body:number;cover:number};
const key=(book:PublishedBook,profileId:string)=>`mt:book-reading:v1:${encodeURIComponent(book.id)}:${encodeURIComponent(profileId)}`;
const inRange=(value:unknown,max:number):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=max;
export function readBookReadingPosition(book:PublishedBook,profileId:string):BookReadingPosition|null{
  try{
    const value=JSON.parse(window.localStorage.getItem(key(book,profileId))??'null');
    if(!value||!sameEdition(value.revision,book.revision)||!['body','cover'].includes(value.component)||!inRange(value.body,bookPreview(book,profileId,'body').pages.length)||!inRange(value.cover,bookPreview(book,profileId,'cover').pages.length))return null;
    return {component:value.component,body:value.body,cover:value.cover};
  }catch{return null;}
}
export function saveBookReadingPosition(book:PublishedBook,profileId:string,position:BookReadingPosition):boolean{
  try{window.localStorage.setItem(key(book,profileId),JSON.stringify({revision:book.revision,...position}));return true;}catch{return false;}
}
export function clearBookReadingPosition(book:PublishedBook,profileId:string):boolean{
  try{window.localStorage.removeItem(key(book,profileId));return true;}catch{return false;}
}
