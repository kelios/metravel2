export type ReadingSectionBox = Readonly<{key:string;top:number;bottom:number;width?:number}>

/** All coordinates are relative to the same viewport/scroll root. The DOM
 * adapter supplies the reading line under the sticky header. */
export function selectActiveReadingSection(
  boxes:readonly ReadingSectionBox[],
  readingLine:number,
  currentKey:string,
):string|null {
  if(!Number.isFinite(readingLine))return null
  const ordered=boxes.filter(box=>Number.isFinite(box.top)&&Number.isFinite(box.bottom)&&box.bottom-box.top>=8&&
    (box.width===undefined||(Number.isFinite(box.width)&&box.width>0))).sort((a,b)=>a.top-b.top)
  if(!ordered.length)return null
  const crosses=(box:ReadingSectionBox)=>box.top<=readingLine&&box.bottom>readingLine
  const current=ordered.find(box=>box.key===currentKey)
  // Reading-line hysteresis avoids flicker for nested or overlapping sections.
  if(current&&crosses(current))return current.key
  let closest:ReadingSectionBox|undefined
  let above:ReadingSectionBox|undefined
  let below:ReadingSectionBox|undefined
  for(const box of ordered) {
    // When equal top positions overlap, preserve document order.
    if(crosses(box)&&(!closest||box.top>closest.top))closest=box
    if(box.top<=readingLine&&box.bottom>0)above=box
    if(box.bottom>0&&!below)below=box
  }
  // In a gap keep partially visible above; otherwise first below; footer
  // retains final section. No geometry means no change rather than guess.
  return (closest??above??below??ordered[ordered.length-1]).key
}
