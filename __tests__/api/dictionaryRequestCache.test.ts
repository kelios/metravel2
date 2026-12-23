import { DictionaryRequestCache } from '@/api/dictionaryRequestCache';
import type { FilterDictionaries } from '@/types/types';
const filters=(name:string)=>({categories:[{id:1,name}]} as FilterDictionaries);

it('separates instances and locales with an injected TTL clock',async()=>{
  let now=100;const a=new DictionaryRequestCache(()=>now,10),b=new DictionaryRequestCache(()=>now,10);
  const loader=jest.fn().mockResolvedValue(filters('fixture'));
  await a.loadFilters('ru',loader);await a.loadFilters('ru',loader);await a.loadFilters('pl',loader);await b.loadFilters('ru',loader);
  expect(loader).toHaveBeenCalledTimes(3);
  now+=11;await a.loadFilters('ru',loader);expect(loader).toHaveBeenCalledTimes(4);
});

it('reset rejects late shared work and cannot repopulate the new cache or restart a stale barrier',async()=>{
  const cache=new DictionaryRequestCache();let resolve!:(value:FilterDictionaries)=>void;
  const old=jest.fn(()=>new Promise<FilterDictionaries>(done=>{resolve=done;}));
  const initial=cache.loadFilters('ru',old);
  const boundary=cache.captureBoundary();
  const barrier=cache.loadFilters('ru',old,{afterRequestSequence:boundary});
  const firstRejected=expect(initial).rejects.toMatchObject({name:'AbortError'});
  const barrierRejected=expect(barrier).rejects.toMatchObject({name:'AbortError'});
  cache.reset();
  const newer=jest.fn().mockResolvedValue(filters('fresh'));
  await cache.loadFilters('ru',newer);
  resolve(filters('old'));await firstRejected;await barrierRejected;
  expect(old).toHaveBeenCalledTimes(1);expect(cache.captureBoundary()).toBeGreaterThan(boundary);
  expect(await cache.loadFilters('ru',newer)).toEqual(filters('fresh'));expect(newer).toHaveBeenCalledTimes(1);
  cache.dispose();await expect(cache.loadFilters('ru',newer)).rejects.toMatchObject({name:'AbortError'});
});


it('checks reset and cancellation even on an already cached result before delivery',async()=>{
  const cache=new DictionaryRequestCache();const loader=jest.fn().mockResolvedValue(filters('cached'));
  await cache.loadFilters('ru',loader);
  const controller=new AbortController();const aborted=cache.loadFilters('ru',loader,{signal:controller.signal});
  controller.abort();await expect(aborted).rejects.toMatchObject({name:'AbortError'});
  const pending=cache.loadFilters('ru',loader);cache.reset();
  await expect(pending).rejects.toMatchObject({name:'AbortError'});expect(loader).toHaveBeenCalledTimes(1);
  await cache.loadFilters('ru',loader);
  await expect(cache.loadFilters('ru',loader,{onRequestStart:()=>cache.reset()})).rejects.toMatchObject({name:'AbortError'});
  expect(loader).toHaveBeenCalledTimes(2);
});
