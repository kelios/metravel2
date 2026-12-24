import type {z} from 'zod';
export interface PageTextIdentity {
  bookId:string; revision:string; profileId:'pocket-150x100'|'album-a5'; component:'body'|'cover'; sourceSha256:string; pageCount:number;
}
export interface PageTextDescriptor extends PageTextIdentity {
  schemaVersion:1; kind:'page-text-layer'; mime:'application/json'; bytes:number; sha256:string; uri:string;
}
export type PageTextBlock={kind:'heading';level:number;text:string}|{kind:'paragraph';text:string}|{kind:'link';text:string;href:string};
export type PageTextPage={number:number;status:'verified';blocks:PageTextBlock[]}|{number:number;status:'blank';visualBlank:true}|{number:number;status:'unavailable'};
export interface PageTextDocument extends PageTextIdentity {schemaVersion:1;contentLocale:'ru';pages:PageTextPage[];}
export const textLayerDescriptorSchema:z.ZodType<PageTextDescriptor>;
export const textLayerDocumentSchema:z.ZodType<PageTextDocument>;
export function matchesIdentity(actual:PageTextIdentity,expected:PageTextIdentity):boolean;
export function validateTextLayerDocument(descriptor:unknown,document:unknown):PageTextDocument;
export function textLayerUri(value:PageTextIdentity&{sha256:string}):string;
export const MAX_TEXT_BYTES:number;
export const MAX_PLAN_BYTES:number;
