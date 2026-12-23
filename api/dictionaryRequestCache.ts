import type { SupportedLocale } from '@/i18n/config';
import type { FilterCountryOption, FilterDictionaries, Filters } from '@/types/types';
import { devWarn } from '@/utils/logger';

export interface DictionaryLoadOptions {
  lang?: string;
  signal?: AbortSignal;
  force?: boolean;
  afterRequestSequence?: number;
  onRequestStart?: (startedAt: number) => void;
}
type Loader<T> = (options: {forceRefresh:boolean}) => Promise<T>;
type RequestMeta = {sequence:number;forced:boolean;startedAt:number};
type CacheEntry<T> = RequestMeta & {data:T;timestamp:number};
type InFlightEntry<T> = RequestMeta & {promise:Promise<T>};
class Bucket<K,T> {
  readonly settled = new Map<K,CacheEntry<T>>();
  readonly inFlight = new Map<K,InFlightEntry<T>>();
  clear(){this.settled.clear();this.inFlight.clear();}
}
const createAbortError=():Error=>Object.assign(new Error('Aborted'),{name:'AbortError'});
/** Cancel one subscriber, never the shared request. */
function detachOnAbort<T>(promise:Promise<T>,signal?:AbortSignal):Promise<T>{
  if(!signal)return promise;
  if(signal.aborted)return Promise.reject(createAbortError());
  return new Promise<T>((resolve,reject)=>{
    const onAbort=()=>reject(createAbortError());
    signal.addEventListener('abort',onAbort,{once:true});
    const cleanup=()=>signal.removeEventListener('abort',onAbort);
    promise.then(value=>{cleanup();resolve(value);},error=>{cleanup();reject(error);});
  });
}

/** One owner for all dictionary keys and refresh sequence barriers. Typed
 * buckets prevent a countries response from populating a filters entry. */
export class DictionaryRequestCache {
  private readonly filters=new Bucket<SupportedLocale,FilterDictionaries>();
  private readonly allFilters=new Bucket<SupportedLocale,Filters>();
  private readonly countries=new Bucket<'search'|'all',FilterCountryOption[]>();
  private sequence=0;
  private generation=0;
  private disposed=false;
  constructor(private readonly now=()=>Date.now(),private readonly ttlMs=10*60*1000){}

  captureBoundary(){return this.sequence;}
  reset(){
    this.generation++;
    this.filters.clear();this.allFilters.clear();this.countries.clear();
    // Do not reuse sequence values while a caller may still hold its boundary.
  }
  dispose(){this.reset();this.disposed=true;}
  loadFilters(locale:SupportedLocale,loader:Loader<FilterDictionaries>,options?:DictionaryLoadOptions){
    return this.load(this.filters,locale,`filters:${locale}`,loader,options);
  }
  loadAllFilters(locale:SupportedLocale,loader:Loader<Filters>,options?:DictionaryLoadOptions){
    return this.load(this.allFilters,locale,`all-filters:${locale}`,loader,options);
  }
  loadCountries(kind:'search'|'all',loader:Loader<FilterCountryOption[]>,options?:DictionaryLoadOptions){
    return this.load(this.countries,kind,kind==='search'?'countries-for-search':'all-countries',loader,options);
  }
  private load<K,T>(bucket:Bucket<K,T>,key:K,label:string,loader:Loader<T>,options?:DictionaryLoadOptions):Promise<T>{
    const generation=this.generation;
    const current=()=>!this.disposed&&generation===this.generation;
    if(!current()||options?.signal?.aborted)return Promise.reject(createAbortError());
    const boundary=options?.afterRequestSequence;
    const fresh=boundary!==undefined;
    const force=options?.force===true||fresh;
    const cached=bucket.settled.get(key);
    if(cached&&this.now()-cached.timestamp<this.ttlMs&&(!force||(fresh&&cached.forced&&cached.sequence>boundary))){
      options?.onRequestStart?.(cached.startedAt);
      if(!current()||options?.signal?.aborted)return Promise.reject(createAbortError());
      return detachOnAbort(Promise.resolve(cached.data),options?.signal).then(data=>{
        if(!current()||options?.signal?.aborted)throw createAbortError();
        return data;
      });
    }
    const subscribe=(promise:Promise<T>)=>detachOnAbort(promise,options?.signal).then(data=>{
      if(!current())throw createAbortError();return data;
    }).catch((error:unknown)=>{
      if(current()&&!fresh&&cached&&!options?.signal?.aborted){
        devWarn(`Using cached ${label} due to error:`,error);return cached.data;
      }
      throw error;
    });
    const inFlight=bucket.inFlight.get(key);
    if(inFlight&&(fresh||!force||inFlight.forced)){
      if(fresh&&(!inFlight.forced||inFlight.sequence<=boundary)){
        return detachOnAbort(inFlight.promise.catch(()=>undefined),options?.signal).then(()=>{
          if(!current())throw createAbortError();
          return this.load(bucket,key,label,loader,options);
        });
      }
      options?.onRequestStart?.(inFlight.startedAt);
      return subscribe(inFlight.promise);
    }
    const sequence=++this.sequence;
    let resolve!:(data:T)=>void,reject!:(error:unknown)=>void;
    const promise=new Promise<T>((done,fail)=>{resolve=done;reject=fail;});
    const entry:InFlightEntry<T>={promise,forced:force,sequence,startedAt:this.now()};
    bucket.inFlight.set(key,entry);
    void (async()=>{
      try{
        const data=await loader({forceRefresh:force});
        if(!current())throw createAbortError();
        const previous=bucket.settled.get(key);
        if(!previous||previous.sequence<sequence)bucket.settled.set(key,{data,timestamp:this.now(),sequence,forced:force,startedAt:entry.startedAt});
        resolve(data);
      }catch(error){reject(error);}
      finally{if(bucket.inFlight.get(key)===entry)bucket.inFlight.delete(key);}
    })();
    options?.onRequestStart?.(entry.startedAt);
    return subscribe(promise);
  }
}
