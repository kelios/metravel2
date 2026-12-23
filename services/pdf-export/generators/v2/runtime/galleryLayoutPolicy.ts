import type {BookSettings} from '@/types/bookSettings'
import type {CaptionPosition,GalleryLayout} from '@/types/pdf-gallery'
import {getGalleryGapMm} from './pdfVisualHelpers'

/** These existing surfaces deliberately have different defaults. The old
 * book/TOC estimate remains explicit; the page renderer's pagination is not
 * silently changed by this contract extraction. */
export type GalleryLayoutContext=
 | {mode:'inline'}
 | {mode:'toc-count';totalPhotos:number;layout:GalleryLayout}
 | {mode:'page';totalPhotos:number}
 | {mode:'portion';totalPhotos:number;captionPolicy:'inline'|'detached'}

export type GalleryLayoutPolicy={
 layout:GalleryLayout
 columns?:number
 showCaptions:boolean
 captionPosition:CaptionPosition
 spacing:NonNullable<BookSettings['gallerySpacing']>
 gapMm:number
 photosPerPage:number
}

export function resolveGalleryLayoutPolicy(settings:BookSettings|undefined,context:GalleryLayoutContext):GalleryLayoutPolicy{
 const legacy=context.mode==='inline'||context.mode==='toc-count'
 const layout=context.mode==='toc-count'?context.layout:(settings?.galleryLayout||'grid') as GalleryLayout
 const columns=legacy?(typeof settings?.galleryColumns==='number'?settings.galleryColumns:undefined):settings?.galleryColumns
 const spacing=settings?.gallerySpacing||'normal'
 const captionPosition=settings?.captionPosition||(legacy?'bottom':'none')
 const showCaptions=settings?.showCaptions!==false&&(context.mode!=='portion'||
   (context.captionPolicy==='inline'&&settings?.captionPosition!=='none'))
 const total=context.mode==='inline'?0:context.totalPhotos
 const configured=settings?.galleryPhotosPerPage
 const photosPerPage=layout==='slideshow'?1
   :configured===0?total
   :typeof configured==='number'&&configured>0?Math.min(total,Math.max(1,configured))
   :legacy?total:Math.min(total,layout==='collage'?5:6)
 return {layout,columns,showCaptions,captionPosition,spacing,gapMm:getGalleryGapMm(spacing),photosPerPage}
}
