/** A seed encodes a deliberately different first card and random entropy for the rest.
 * Keeping both in the round snapshot reproduces the same board after reload. */
export type MiniMemorySeed={head:number;entropy:number}
export function newMiniMemorySeed(cards:number,previousHead:number):MiniMemorySeed{
  const draw=Math.floor(Math.random()*(cards-1))
  const head=draw>=previousHead?draw+1:draw
  return {head,entropy:Math.floor(Math.random()*0x100000000)}
}
export function miniMemoryOrder(cards:number,seed:MiniMemorySeed):number[]{
  let random=seed.entropy>>>0
  const rest=Array.from({length:cards},(_,i)=>i).filter(i=>i!==seed.head)
  for(let i=rest.length-1;i>0;i--){
    random=(Math.imul(random,1664525)+1013904223)>>>0
    const j=random%(i+1)
    ;[rest[i],rest[j]]=[rest[j],rest[i]]
  }
  return [seed.head,...rest]
}
