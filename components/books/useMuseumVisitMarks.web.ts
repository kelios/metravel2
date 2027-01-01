import {useEffect,useState} from 'react';
import type {MuseumPassport} from '@/data/travelBooks/schema/museumPassports';
/** Marks store numbers, so they carry over only between revisions with the same numbered museum list. */
export const sameMuseumNumbering:Readonly<Record<string,readonly string[]>>={
  '2026-12-30-sticker-envelope-v1':['2026-11-28-paper-theatre-v1'],
};
const storageKey=(passport:MuseumPassport)=>`mt:museum-visits:v1:${encodeURIComponent(passport.id)}`;
const scopeKey=(passport:MuseumPassport)=>`${passport.id}:${passport.revision}`;
function read(passport:MuseumPassport):Set<number>|null{
  try{
    const value=JSON.parse(window.localStorage.getItem(storageKey(passport))??'null');
    if(!value||![passport.revision,...sameMuseumNumbering[passport.revision]??[]].includes(value.revision)||!Array.isArray(value.visited))return new Set();
    const allowed=new Set(passport.museums.map(museum=>museum.number));
    return new Set(value.visited.filter((number:unknown):number is number=>typeof number==='number'&&Number.isInteger(number)&&allowed.has(number)));
  }catch{return null;}
}
export function useMuseumVisitMarks(passport:MuseumPassport){
  const scope=scopeKey(passport);
  const [state,setState]=useState<{scope:string;visited:Set<number>;error:boolean}>();
  const ready=state?.scope===scope;
  const visited=ready?state!.visited:new Set<number>();
  useEffect(()=>{
    const sync=()=>{const restored=read(passport);setState({scope,visited:restored??new Set(),error:restored===null});};
    sync();const onStorage=(event:StorageEvent)=>{if(event.key===storageKey(passport)||event.key===null)sync();};
    window.addEventListener('storage',onStorage);return()=>window.removeEventListener('storage',onStorage);
  },[passport,scope]);
  const change=(number:number,checked:boolean)=>{
    if(!ready||!passport.museums.some(museum=>museum.number===number))return;
    const next=new Set(state!.error?visited:read(passport)??visited);
    if(checked)next.add(number);else next.delete(number);
    try{window.localStorage.setItem(storageKey(passport),JSON.stringify({revision:passport.revision,visited:[...next].sort((a,b)=>a-b)}));setState({scope,visited:next,error:false});}
    catch{setState({scope,visited:next,error:true});}
  };
  const clear=()=>{
    if(!ready)return;
    try{window.localStorage.removeItem(storageKey(passport));setState({scope,visited:new Set(),error:false});}
    catch{setState({scope,visited,error:true});}
  };
  return {ready,visited,error:ready&&state!.error,change,clear};
}
