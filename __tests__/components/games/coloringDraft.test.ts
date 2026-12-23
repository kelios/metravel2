import {parseColoringDraft,serializeColoringDraft} from '@/components/games/coloringDraft'
import type {Paint} from '@/components/games/coloringRegions'
it('restores exact two painted regions only for the same immutable raster',()=>{
 const paint:Paint=new Map([[1,[1,2,3]],[3,[4,5,6]]])
 const value=JSON.parse(JSON.stringify(serializeColoringDraft(paint,'/same.webp',3)))
 expect([...parseColoringDraft(value,'/same.webp',3)!]).toEqual([...paint])
 expect(parseColoringDraft(value,'/other.webp',3)).toBeNull()
 expect(parseColoringDraft(value,'/same.webp',4)).toBeNull()
 expect(serializeColoringDraft(new Map(),'/same.webp',3)).toBeUndefined()
})
it('rejects duplicate, invalid or out-of-range stored region colors',()=>{
 const base={kind:'coloring-v1',src:'/same.webp',count:3}
 for(const entries of [[[1,[1,2,3]],[1,[4,5,6]]],[[4,[1,2,3]]],[[1,[256,2,3]]],[[1,[1.5,2,3]]]])
 expect(parseColoringDraft({...base,entries},'/same.webp',3)).toBeNull()
})
