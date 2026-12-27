import type {VerifiedBookAsset} from './download';

export const MAX_BOOK_ASSET_BYTES = 64 * 1024 * 1024;

/** Size-bounded reading before allocation, then exact byte identity. */
export async function readBoundedBookAsset(file:VerifiedBookAsset,signal:AbortSignal):Promise<Uint8Array<ArrayBuffer>>{
  if(!Number.isSafeInteger(file.bytes)||file.bytes<1||file.bytes>MAX_BOOK_ASSET_BYTES)throw new Error('BOOK_ASSET_SIZE');
  const response=await fetch(file.uri,{credentials:'omit',signal});
  if(!response.ok||!response.body){await response.body?.cancel().catch(()=>undefined);throw new Error('BOOK_PACK_HTTP');}
  const length=response.headers.get('content-length');
  if(length!==null&&!response.headers.get('content-encoding')&&Number(length)!==file.bytes){await response.body.cancel().catch(()=>undefined);throw new Error('BOOK_PACK_SIZE');}
  const buffer=new Uint8Array(file.bytes);let offset=0;
  const reader=response.body.getReader();
  try{
    while(true){
      signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;
      if(offset+value.length>buffer.length)throw new Error('BOOK_PACK_SIZE');
      buffer.set(value,offset);offset+=value.length;
    }
  }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
  if(offset!==file.bytes)throw new Error('BOOK_PACK_SIZE');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
  signal.throwIfAborted();if(hash!==file.sha256)throw new Error('BOOK_PACK_HASH');return buffer;
}
