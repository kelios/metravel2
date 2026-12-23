import {pickBestRowPartition,type PartitionMetrics} from '@/services/pdf-export/generators/v2/runtime/renderers/justifiedGalleryPartition'

type Photo={id:number;aspect:number;caption?:string}
function legacy(photos:Photo[],width:number,height:number,gap:number,captions:boolean,metrics?:{rows:number;segments:number}){
 const n=photos.length
 const partitions:Array<Array<[number,number]>>=[]
 if(n<=12){
  for(let mask=0;mask<(1<<(n-1));mask++){
   const bounds:Array<[number,number]>=[];let start=0
   for(let i=0;i<n-1;i++)if(mask&(1<<i)){bounds.push([start,i+1]);start=i+1}
   bounds.push([start,n]);partitions.push(bounds)
  }
 }else{
  const sum=photos.reduce((acc,p)=>acc+p.aspect,0),target=Math.max(40,Math.sqrt(width*height/sum))
  const bounds:Array<[number,number]>=[];let start=0,acc=0
  photos.forEach((photo,i)=>{acc+=photo.aspect;if(acc*target>=width||i===n-1){bounds.push([start,i+1]);start=i+1;acc=0}})
  partitions.push(bounds)
 }
 let best:{rows:Photo[][];rowHeights:number[]}|null=null,coverage=-1
 for(const bounds of partitions){
  const rows=bounds.map(([start,end])=>photos.slice(start,end))
  if(metrics)metrics.rows+=rows.length
  const data=rows.map(row=>{
   if(metrics)metrics.segments++
   const aspectSum=row.reduce((acc,p)=>acc+p.aspect,0),innerWidth=width-gap*(row.length-1)
   if(innerWidth<=0||aspectSum<=0)return null
   return {aspectSum,raw:innerWidth/aspectSum,caption:captions&&row.some(p=>p.caption)?8:0}
  })
  if(data.some(r=>!r))continue
  const valid=data as Array<{aspectSum:number;raw:number;caption:number}>
  const budget=height-gap*(rows.length-1)-valid.reduce((sum,r)=>sum+r.caption,0)
  if(budget<=0)continue
  const scale=Math.min(1,budget/valid.reduce((sum,r)=>sum+r.raw,0))
  const rowHeights=valid.map(r=>r.raw*scale)
  const score=valid.reduce((sum,r,i)=>sum+r.aspectSum*rowHeights[i]*rowHeights[i],0)/(width*height)
  if(score>coverage){coverage=score;best={rows,rowHeights}}
 }
 return best??{rows:[photos],rowHeights:[height]}
}

function fixtures(n:number,seed:number){
 let state=seed
 return Array.from({length:n},(_,id)=>{
  state=(Math.imul(state,1664525)+1013904223)>>>0
  return {id,aspect:.3+state/0xffffffff*2.9,...(state%3===0?{caption:'Caption'}:{})}
 })
}
it('has exact floating-point and tie-order parity with the legacy exhaustive and greedy solvers',()=>{
 for(let n=1;n<=16;n++)for(const seed of [1,27,83])for(const captions of [true,false]){
  const photos=fixtures(n,seed)
  for(const [width,height,gap] of [[160,190,6],[110,150,8],[220,130,3]]){
   expect(pickBestRowPartition(photos,width,height,gap,captions,8)).toEqual(legacy(photos,width,height,gap,captions))
  }
 }
 const equal=Array.from({length:12},(_,id)=>({id,aspect:1}))
 expect(pickBestRowPartition(equal,160,190,6,true,8)).toEqual(legacy(equal,160,190,6,true))
})
it('counts structural allocations/segment evaluations on the same twelve-photo fixture',()=>{
 const photos=fixtures(12,27)
 const old={rows:0,segments:0},metrics:PartitionMetrics={segmentEvaluations:0,candidateCount:0,materializedRows:0}
 const start=performance.now(),expected=legacy(photos,160,190,6,true,old),oldTime=performance.now()-start
 const nextStart=performance.now(),actual=pickBestRowPartition(photos,160,190,6,true,8,metrics),newTime=performance.now()-nextStart
 expect(actual).toEqual(expected)
 expect(metrics.candidateCount).toBe(2048)
 expect(metrics.segmentEvaluations).toBe(78)
 expect(metrics.materializedRows).toBe(actual.rows.length)
 expect(metrics.segmentEvaluations).toBeLessThan(old.segments)
 expect(metrics.materializedRows).toBeLessThan(old.rows)
 // Optional diagnostic only; avoid flaky timing as a unit assertion.
 if(process.env.MEASURE_GALLERY_PARTITION==='1')console.info({oldTime,newTime,old,metrics})
})
