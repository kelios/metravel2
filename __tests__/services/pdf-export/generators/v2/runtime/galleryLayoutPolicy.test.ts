import {resolveGalleryLayoutPolicy} from '@/services/pdf-export/generators/v2/runtime/galleryLayoutPolicy'
import type {GalleryLayout} from '@/types/pdf-gallery'
import type {BookSettings} from '@/types/bookSettings'

const layouts:GalleryLayout[]=['grid','masonry','collage','polaroid','slideshow']
const settings=(value:Partial<BookSettings>)=>value as BookSettings
it.each(layouts)('preserves explicit %s inline/legacy count/page/portion defaults',layout=>{
 const input=settings({galleryLayout:layout})
 const page=resolveGalleryLayoutPolicy(input,{mode:'page',totalPhotos:12})
 const inline=resolveGalleryLayoutPolicy(input,{mode:'inline'})
 const count=resolveGalleryLayoutPolicy(input,{mode:'toc-count',layout,totalPhotos:12})
 expect(inline).toEqual(expect.objectContaining({layout,captionPosition:'bottom',showCaptions:true,spacing:'normal',gapMm:6}))
 expect(page).toEqual(expect.objectContaining({layout,captionPosition:'none',showCaptions:true,photosPerPage:layout==='slideshow'?1:layout==='collage'?5:6}))
 expect(count.photosPerPage).toBe(layout==='slideshow'?1:12)
 expect(resolveGalleryLayoutPolicy(input,{mode:'portion',captionPolicy:'inline',totalPhotos:12})).toEqual(page)
 expect(resolveGalleryLayoutPolicy(input,{mode:'portion',captionPolicy:'detached',totalPhotos:12}).showCaptions).toBe(false)
})
it.each([0,2,20])('preserves configured %i images and captions/spacing in all modes',configured=>{
 const input=settings({galleryLayout:'grid',galleryPhotosPerPage:configured,gallerySpacing:'spacious',galleryColumns:4,captionPosition:'none',showCaptions:true})
 const page=resolveGalleryLayoutPolicy(input,{mode:'page',totalPhotos:12})
 expect(page).toEqual(expect.objectContaining({photosPerPage:configured===0?12:Math.min(12,configured),columns:4,gapMm:8,captionPosition:'none',showCaptions:true}))
 expect(resolveGalleryLayoutPolicy(input,{mode:'portion',totalPhotos:12,captionPolicy:'inline'}).showCaptions).toBe(false)
 expect(resolveGalleryLayoutPolicy(input,{mode:'toc-count',layout:'grid',totalPhotos:12}).photosPerPage).toBe(page.photosPerPage)
})
it('keeps captions off when explicitly disabled, compact gap and small page limits',()=>{
 const input=settings({galleryLayout:'collage',showCaptions:false,captionPosition:'top',gallerySpacing:'compact'})
 expect(resolveGalleryLayoutPolicy(input,{mode:'page',totalPhotos:2})).toEqual(expect.objectContaining({photosPerPage:2,showCaptions:false,captionPosition:'top',gapMm:3}))
})
