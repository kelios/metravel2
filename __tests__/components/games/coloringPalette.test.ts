import {ALL_COLORING_PALETTE,BASE_COLORING_PALETTE,EXTRA_COLORING_PALETTE,swatchCheckColor} from '@/components/games/coloringPalette'
import {paintColoringRegion} from '@/components/games/coloringRegions'
import {parseColoringDraft,serializeColoringDraft} from '@/components/games/coloringDraft'
it('preserves eight base colors and keeps extra pastel/neutral colors as real editable draft RGB values',()=>{
 expect(BASE_COLORING_PALETTE).toHaveLength(8)
 expect(ALL_COLORING_PALETTE.slice(0,8)).toEqual(BASE_COLORING_PALETTE)
 expect(new Set(ALL_COLORING_PALETTE.map(color=>color.key)).size).toBe(ALL_COLORING_PALETTE.length)
 const cream=EXTRA_COLORING_PALETTE.find(color=>color.key==='cream')!
 const paint=paintColoringRegion(new Map(),1,cream.rgb)
 expect(parseColoringDraft(serializeColoringDraft(paint,'/same.webp',2),'/same.webp',2)?.get(1)).toEqual(cream.rgb)
 expect(swatchCheckColor(cream.rgb)).toBe('#000000')
 expect(swatchCheckColor([0,0,0])).toBe('#ffffff')
})
