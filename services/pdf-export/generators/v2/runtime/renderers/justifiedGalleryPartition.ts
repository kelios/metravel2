/** Pure photo-row solver. Preserve previous mask ordering and arithmetic; no
 * candidate photo slices and no prefix subtraction (which could alter ties). */
type PhotoGeometry={aspect:number;caption?:string}
type Segment={aspectSum:number;rawHeightMm:number;captionMm:number}
type Bounds=[number,number]
export type JustifiedRowsResult<T>={rows:T[][];rowHeights:number[]}
export type PartitionMetrics={segmentEvaluations:number;candidateCount:number;materializedRows:number}

function segment(aspectSum:number,count:number,hasCaption:boolean,width:number,gap:number,captionBlock:number):Segment|null{
 const innerWidthMm=width-gap*(count-1)
 if(innerWidthMm<=0||aspectSum<=0)return null
 return {aspectSum,rawHeightMm:innerWidthMm/aspectSum,captionMm:hasCaption?captionBlock:0}
}
function greedyPartition(photos:readonly PhotoGeometry[],width:number,height:number):Bounds[]{
 const aspectSum=photos.reduce((sum,p)=>sum+p.aspect,0)
 const targetRowHeightMm=Math.max(40,Math.sqrt((width*height)/aspectSum))
 const bounds:Bounds[]=[]
 let start=0,acc=0
 for(let i=0;i<photos.length;i++){
  acc+=photos[i].aspect
  if(acc*targetRowHeightMm>=width||i===photos.length-1){
   bounds.push([start,i+1]);start=i+1;acc=0
  }
 }
 return bounds
}

export function pickBestRowPartition<T extends PhotoGeometry>(
 photos:T[],contentWidthMm:number,contentHeightMm:number,gapMm:number,showCaptions:boolean,
 captionBlockMm:number,metrics?:PartitionMetrics,
):JustifiedRowsResult<T>{
 const n=photos.length
 if(metrics){metrics.segmentEvaluations=0;metrics.candidateCount=0;metrics.materializedRows=0}
 if(!n)return {rows:[photos],rowHeights:[contentHeightMm]}
 const captionBlock=showCaptions?captionBlockMm:0
 const rowData:Array<Segment|null>=new Array(n)
 const ends:number[]=new Array(n)
 let bestCoverage=-1
 let bestEnds:number[]|null=null
 let bestHeights:number[]=[]
 function consider(count:number){
  if(metrics)metrics.candidateCount++
  let captionsTotalMm=0,rawHeightTotalMm=0
  for(let i=0;i<count;i++){
   const data=rowData[i]
   if(!data)return
   captionsTotalMm+=data.captionMm
   rawHeightTotalMm+=data.rawHeightMm
  }
  const heightBudgetMm=contentHeightMm-gapMm*(count-1)-captionsTotalMm
  if(heightBudgetMm<=0)return
  const scale=Math.min(1,heightBudgetMm/rawHeightTotalMm)
  let photoAreaMm2=0
  for(let i=0;i<count;i++){
   const data=rowData[i]!
   const rowHeight=data.rawHeightMm*scale
   photoAreaMm2+=data.aspectSum*rowHeight*rowHeight
  }
  const coverage=photoAreaMm2/(contentWidthMm*contentHeightMm)
  if(coverage>bestCoverage){
   bestCoverage=coverage
   bestEnds=ends.slice(0,count)
   bestHeights=Array.from({length:count},(_,i)=>rowData[i]!.rawHeightMm*scale)
  }
 }
 if(n<=12){
  // Incremental sums start at zero for each segment, exactly as old slice.reduce.
  const table:Array<Array<Segment|null>>=[]
  for(let start=0;start<n;start++){
   const data:Array<Segment|null>=[]
   let aspectSum=0,hasCaption=false
   for(let end=start;end<n;end++){
    aspectSum+=photos[end].aspect
    hasCaption=hasCaption||Boolean(photos[end].caption)
    data.push(segment(aspectSum,end-start+1,hasCaption,contentWidthMm,gapMm,captionBlock))
    if(metrics)metrics.segmentEvaluations++
   }
   table.push(data)
  }
  const maskLimit=1<<(n-1)
  for(let mask=0;mask<maskLimit;mask++){
   let start=0,count=0
   for(let i=0;i<n-1;i++){
    if(mask&(1<<i)){
     rowData[count]=table[start][i-start];ends[count]=i+1
     count++;start=i+1
    }
   }
   rowData[count]=table[start][n-1-start];ends[count]=n
   consider(count+1)
  }
 }else{
  // Exactly one greedy partition for large, uncapped pages; do not build O(n²) stats.
  const bounds=greedyPartition(photos,contentWidthMm,contentHeightMm)
  bounds.forEach(([start,end],i)=>{
   let aspectSum=0,hasCaption=false
   for(let cursor=start;cursor<end;cursor++){
    aspectSum+=photos[cursor].aspect;hasCaption=hasCaption||Boolean(photos[cursor].caption)
   }
   rowData[i]=segment(aspectSum,end-start,hasCaption,contentWidthMm,gapMm,captionBlock)
   ends[i]=end
   if(metrics)metrics.segmentEvaluations++
  })
  consider(bounds.length)
 }
 // TypeScript control flow does not observe assignments inside consider().
 const selected=bestEnds as number[]|null
 if(!selected)return {rows:[photos],rowHeights:[contentHeightMm]}
 let start=0
 const rows=selected.map(end=>{const row=photos.slice(start,end);start=end;return row})
 if(metrics)metrics.materializedRows=rows.length
 return {rows,rowHeights:bestHeights}
}
