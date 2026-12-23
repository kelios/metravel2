import {getThemedColors} from '@/constants/designSystem'
import {imageGridStyles} from '@/components/travel/stableContent/webStyles/imageGrids'
import {floatStyles} from '@/components/travel/stableContent/webStyles/floats'
import {ContentParser} from '@/services/pdf-export/parsers/ContentParser'
import {
 IMAGE_GALLERY_LAYOUTS,SINGLE_IMAGE_LAYOUTS,MIXED_GALLERY_STACK,imageGalleryClassName,
 singleImageClassName,parseImageGalleryLayout,parseSingleImageLayout,isImageGalleryWrapper,
} from '@/utils/richTextImageLayoutContract'

const golden=[
 ['stack-landscape','img-stack-landscape img-row-2 img-row-2-landscape','stack-landscape',2],
 ['pair-portraits','img-pair-portraits img-row-2 img-row-2-portrait','pair-portraits',2],
 ['pair-mixed','img-pair-mixed img-row-2 img-row-2-mixed','pair-mixed',2],
 ['pair-balanced','img-pair-balanced img-row-2 img-row-2-balanced','pair-balanced',2],
 ['quilt-3','img-quilt-3 img-grid-mixed','quilt-3',2],
 ['quilt-3-reverse','img-quilt-3 img-grid-mixed img-grid-mixed-reverse','quilt-3',2],
 ['quilt-4','img-quilt-4 img-grid img-grid-quilt','quilt-4',6],
 ['pair-grid','img-pair-grid img-grid img-grid-balanced','pair-grid',2],
 ['column-portraits','img-column-portraits img-grid img-grid-portrait','column-portraits',2],
 ['editorial-grid','img-editorial-grid img-grid','editorial-grid',3],
 ['portrait-triptych','img-portrait-triptych img-grid img-grid-portrait','grid-portrait',2],
 ['portrait-quartet','img-portrait-quartet img-grid img-grid-portrait','grid-portrait',2],
] as const
it.each(golden)('round trips generated %s, existing compound classes and PDF geometry',(id,classes,layout,columns)=>{
 expect(imageGalleryClassName(id)).toBe(classes)
 expect(parseImageGalleryLayout(classes,4)).toEqual({id,layout,columns})
 const blocks=new ContentParser().parse(`<div class="${classes}"><p><img src="a.jpg"></p><p><img src="b.jpg"></p></div>`)
 expect(blocks).toContainEqual(expect.objectContaining({type:'image-gallery',layout,columns}))
})
it.each(IMAGE_GALLERY_LAYOUTS)('recognizes complete class-token grammar for $id',entry=>{
 expect(parseImageGalleryLayout(imageGalleryClassName(entry.id),8)).toEqual({
  id:entry.id,layout:entry.pdf,columns:entry.columns??4,
 })
})
it('uses exact tokens and old precedence, not substring lookalikes; unknown legacy falls back',()=>{
 expect(parseImageGalleryLayout('img-grid img-not-quilt-4 my-img-pair-mixed',7)).toEqual({id:'grid-default',layout:'grid-default',columns:4})
 expect(parseImageGalleryLayout('img-row-2 img-grid',4).columns).toBe(2)
 expect(parseImageGalleryLayout('img-grid',6).columns).toBe(3)
 expect(parseImageGalleryLayout('img-grid-quilt img-quilt-4 img-pair-mixed',4).layout).toBe('pair-mixed')
 expect(isImageGalleryWrapper('img-jrow jrow-ar-2')).toBe(true)
 expect(isImageGalleryWrapper('my-img-grid')).toBe(false)
 for(const entry of SINGLE_IMAGE_LAYOUTS)expect(parseSingleImageLayout(singleImageClassName(entry.id))).toBe(entry.id)
 expect(parseSingleImageLayout('not-img-float-left')).toBeUndefined()
})
it('web stylesheet covers every generated image-layout token, including nested mixed stack',()=>{
 const colors=getThemedColors(false)
 const css=imageGridStyles(colors,'rich')+floatStyles(colors,'rich')
 for(const token of new Set([
  ...IMAGE_GALLERY_LAYOUTS.flatMap<string>(layout=>layout.classes),
  ...SINGLE_IMAGE_LAYOUTS.flatMap<string>(layout=>layout.classes),MIXED_GALLERY_STACK,
 ])){
  expect(css).toMatch(new RegExp('\\.'+token+'(?=[\\s>{,.#:\\[])'))
 }
})
