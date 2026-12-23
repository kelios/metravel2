/**
 * Canonical rich-text layout grammar shared by HTML generation and PDF parsing.
 * Order is intentional: authored primary classes take precedence over their
 * generic row/grid aliases, matching the existing PDF renderer contract.
 */
export const IMAGE_GALLERY_LAYOUTS = [
  {id:'stack-landscape',classes:['img-stack-landscape','img-row-2','img-row-2-landscape'],match:['img-stack-landscape'],pdf:'stack-landscape',columns:2},
  {id:'pair-portraits',classes:['img-pair-portraits','img-row-2','img-row-2-portrait'],match:['img-pair-portraits'],pdf:'pair-portraits',columns:2},
  {id:'pair-mixed',classes:['img-pair-mixed','img-row-2','img-row-2-mixed'],match:['img-pair-mixed'],pdf:'pair-mixed',columns:2},
  {id:'pair-balanced',classes:['img-pair-balanced','img-row-2','img-row-2-balanced'],match:['img-pair-balanced'],pdf:'pair-balanced',columns:2},
  {id:'quilt-3-reverse',classes:['img-quilt-3','img-grid-mixed','img-grid-mixed-reverse'],match:['img-quilt-3','img-grid-mixed-reverse'],pdf:'quilt-3',columns:2},
  {id:'quilt-3',classes:['img-quilt-3','img-grid-mixed'],match:['img-quilt-3'],pdf:'quilt-3',columns:2},
  {id:'quilt-4',classes:['img-quilt-4','img-grid','img-grid-quilt'],match:['img-quilt-4'],pdf:'quilt-4',columns:6},
  {id:'pair-grid',classes:['img-pair-grid','img-grid','img-grid-balanced'],match:['img-pair-grid'],pdf:'pair-grid',columns:2},
  {id:'column-portraits',classes:['img-column-portraits','img-grid','img-grid-portrait'],match:['img-column-portraits'],pdf:'column-portraits',columns:2},
  {id:'editorial-grid',classes:['img-editorial-grid','img-grid'],match:['img-editorial-grid'],pdf:'editorial-grid',columns:3},
  // Legacy standalone modifiers remain supported, but not substring lookalikes.
  {id:'row-2-landscape',classes:['img-row-2-landscape'],match:['img-row-2-landscape'],pdf:'row-2-landscape',columns:2},
  {id:'row-2-portrait',classes:['img-row-2-portrait'],match:['img-row-2-portrait'],pdf:'row-2-portrait',columns:2},
  {id:'row-2-mixed',classes:['img-row-2-mixed'],match:['img-row-2-mixed'],pdf:'row-2-mixed',columns:2},
  {id:'row-2-balanced',classes:['img-row-2-balanced'],match:['img-row-2-balanced'],pdf:'row-2-balanced',columns:2},
  {id:'grid-mixed-reverse',classes:['img-grid-mixed-reverse'],match:['img-grid-mixed-reverse'],pdf:'grid-mixed-reverse',columns:2},
  {id:'grid-mixed',classes:['img-grid-mixed'],match:['img-grid-mixed'],pdf:'grid-mixed',columns:2},
  {id:'grid-balanced',classes:['img-grid-balanced'],match:['img-grid-balanced'],pdf:'grid-balanced',columns:2},
  {id:'grid-quilt',classes:['img-grid-quilt'],match:['img-grid-quilt'],pdf:'grid-quilt',columns:6},
  // Portrait stories already render as the generic portrait gallery in PDF.
  {id:'portrait-triptych',classes:['img-portrait-triptych','img-grid','img-grid-portrait'],match:['img-portrait-triptych','img-grid-portrait'],pdf:'grid-portrait',columns:2},
  {id:'portrait-quartet',classes:['img-portrait-quartet','img-grid','img-grid-portrait'],match:['img-portrait-quartet','img-grid-portrait'],pdf:'grid-portrait',columns:2},
  {id:'grid-portrait',classes:['img-grid-portrait'],match:['img-grid-portrait'],pdf:'grid-portrait',columns:2},
  {id:'grid-default',classes:['img-grid'],match:[],pdf:'grid-default',columns:null},
] as const
export type ImageGalleryLayoutId=typeof IMAGE_GALLERY_LAYOUTS[number]['id']
export type PdfImageGalleryLayout=typeof IMAGE_GALLERY_LAYOUTS[number]['pdf']

export const SINGLE_IMAGE_LAYOUTS=[
  {id:'single-wide',classes:['img-single-wide','figure-landscape']},
  {id:'float-left',classes:['img-float-left','figure-portrait']},
  {id:'float-right',classes:['img-float-right','figure-portrait']},
] as const
export type SingleImageLayoutId=typeof SINGLE_IMAGE_LAYOUTS[number]['id']
export const SINGLE_IMAGE_LAYOUT_TOKENS=[...new Set<string>(SINGLE_IMAGE_LAYOUTS.flatMap<string>(layout=>layout.classes))]
export const MIXED_GALLERY_STACK='img-grid-mixed-stack'

const tokens=(className:string)=>new Set(className.toLowerCase().split(/\s+/).filter(Boolean))
export function imageGalleryClassName(id:ImageGalleryLayoutId):string{
 return IMAGE_GALLERY_LAYOUTS.find(layout=>layout.id===id)!.classes.join(' ')
}
export function singleImageClassName(id:SingleImageLayoutId):string{
 return SINGLE_IMAGE_LAYOUTS.find(layout=>layout.id===id)!.classes.join(' ')
}
export function parseSingleImageLayout(className:string):SingleImageLayoutId|undefined{
 const classes=tokens(className)
 return SINGLE_IMAGE_LAYOUTS.find(layout=>classes.has(layout.classes[0]))?.id
}
export function parseImageGalleryLayout(className:string,imageCount:number):{id:ImageGalleryLayoutId;layout:PdfImageGalleryLayout;columns:number}{
 const classes=tokens(className)
 const matched=IMAGE_GALLERY_LAYOUTS.find(layout=>layout.match.every(token=>classes.has(token)))!
 return {id:matched.id,layout:matched.pdf,columns:matched.columns??(imageCount<=4?2:imageCount<=6?3:4)}
}
const WRAPPER_TOKENS=new Set<string>(['img-jrow','img-row-2',MIXED_GALLERY_STACK,...IMAGE_GALLERY_LAYOUTS.flatMap<string>(layout=>layout.classes)])
export function isImageGalleryWrapper(className:string):boolean{
 return [...tokens(className)].some(token=>WRAPPER_TOKENS.has(token))
}
