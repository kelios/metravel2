export const MAX_IMPORTED_DESCRIPTION_BYTES=1024*1024;
export const DESCRIPTION_TEXT_MIME_TYPES=['text/plain','text/markdown','text/x-markdown'] as const;
export type DescriptionTextAsset={uri:string;name?:string;mimeType?:string;size?:number;file?:File};
export type DescriptionImportFailure='type'|'size'|'empty';
export class DescriptionImportError extends Error{constructor(public reason:DescriptionImportFailure){super(reason);}}
export function validateDescriptionTextMetadata(asset:DescriptionTextAsset):void{
  const name=String(asset.name??'').trim();const extension=/\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  const recognized=['txt','md','markdown'].includes(extension??'');
  const mime=String(asset.mimeType??'').split(';')[0].trim().toLowerCase();
  const plain=(DESCRIPTION_TEXT_MIME_TYPES as readonly string[]).includes(mime);
  if((extension&&!recognized)||(!plain&&mime!==''&&mime!=='application/octet-stream')||(!recognized&&!plain))throw new DescriptionImportError('type');
}
export function validateDescriptionTextSize(size:unknown):void{
  if(typeof size!=='number'||!Number.isSafeInteger(size)||size<0||size>MAX_IMPORTED_DESCRIPTION_BYTES)throw new DescriptionImportError('size');
}
export function normalizeImportedDescriptionText(value:string):string{
  if(typeof value!=='string')throw new DescriptionImportError('type');
  // Count UTF-8 bytes without requiring TextEncoder on native Hermes.
  let bytes=0;
  for(const char of value){const code=char.codePointAt(0)!;if(code>=0xd800&&code<=0xdfff)throw new DescriptionImportError('type');bytes+=code<=0x7f?1:code<=0x7ff?2:code<=0xffff?3:4;if(bytes>MAX_IMPORTED_DESCRIPTION_BYTES)throw new DescriptionImportError('size');}
  const text=value.replace(/^\ufeff/,'');
  // Reject invalid decoding, NUL/binary control bytes and known document magic;
  // ordinary tabs, newline, CR and multilingual Unicode remain valid.
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31)
      || (code >= 0x7f && code <= 0x9f) || code === 0xfffd) throw new DescriptionImportError('type');
  }
  if(/^%PDF-/i.test(text)||/^GIF8[79]a/.test(text))throw new DescriptionImportError('type');
  const cleaned=text.trim();if(!cleaned)throw new DescriptionImportError('empty');return cleaned;
}
