import type {Paint} from './coloringRegions'
export type ColoringHistory={entries:readonly Paint[];index:number}
export const newColoringHistory=(paint:Paint=new Map()):ColoringHistory=>({entries:[paint],index:0})
export const currentColoringPaint=(history:ColoringHistory):Paint=>history.entries[history.index]
export function applyColoringPaint(history:ColoringHistory,next:Paint):ColoringHistory{
 if(next===currentColoringPaint(history))return history
 const entries=[...history.entries.slice(0,history.index+1).slice(-63),next]
 return {entries,index:entries.length-1}
}
export const undoColoring=(history:ColoringHistory):ColoringHistory=>history.index>0?{...history,index:history.index-1}:history
export const redoColoring=(history:ColoringHistory):ColoringHistory=>history.index+1<history.entries.length?{...history,index:history.index+1}:history
