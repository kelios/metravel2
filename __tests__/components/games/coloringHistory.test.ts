import {applyColoringPaint,currentColoringPaint,newColoringHistory,redoColoring,undoColoring} from '@/components/games/coloringHistory'
import {paintColoringRegion,renderColoringRegions,labelColoringRegions} from '@/components/games/coloringRegions'
it('undo/redo restores exact pixels twice and a new branch drops redo',()=>{
 const original=new Uint8ClampedArray([255,255,255,255,0,0,0,255,255,255,255,255])
 const regions=labelColoringRegions(original,3,1)
 const pixels=(history:ReturnType<typeof newColoringHistory>)=>{
  const result=new Uint8ClampedArray(original.length)
  renderColoringRegions(original,result,regions,currentColoringPaint(history))
  return [...result]
 }
 const empty=newColoringHistory()
 const first=applyColoringPaint(empty,paintColoringRegion(currentColoringPaint(empty),1,[255,0,0]))
 const two=applyColoringPaint(first,paintColoringRegion(currentColoringPaint(first),2,[0,0,255]))
 const back=undoColoring(undoColoring(two))
 expect(pixels(back)).toEqual([...original])
 expect(pixels(redoColoring(redoColoring(back)))).toEqual(pixels(two))
 const branch=applyColoringPaint(redoColoring(back),paintColoringRegion(currentColoringPaint(first),2,[0,255,0]))
 expect(redoColoring(branch)).toBe(branch)
 expect(pixels(branch)).not.toEqual(pixels(two))
})

it('erases only one region, preserves contour and second fill, and supports undo (#4786)',()=>{
 const {eraseColoringRegion}=require('@/components/games/coloringRegions') as typeof import('@/components/games/coloringRegions')
 const original=new Uint8ClampedArray([255,255,255,255,0,0,0,255,255,255,255,255])
 const regions=labelColoringRegions(original,3,1)
 const before=paintColoringRegion(paintColoringRegion(new Map(),1,[255,0,0]),2,[0,0,255])
 const history=newColoringHistory(before)
 const erased=applyColoringPaint(history,eraseColoringRegion(before,1))
 const output=new Uint8ClampedArray(original.length)
 renderColoringRegions(original,output,regions,currentColoringPaint(erased))
 expect([...output]).toEqual([255,255,255,255,0,0,0,255,0,0,255,255])
 expect(currentColoringPaint(undoColoring(erased))).toBe(before)
 expect(eraseColoringRegion(before,-1)).toBe(before)
})
