import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useTranslation } from '@/i18n/LocaleProvider'
import { formatInteger } from '@/i18n/format'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import type { TravelMediaImage } from '@/types/types'
import { buildResponsiveImagePropsFromMedia } from '@/utils/travelMediaVariants'

type GridImage = { url?: string; thumb_url?: string; caption?: string; media?: TravelMediaImage | null }

export default function PhotoIndexGrid({ images, currentIndex, onSelect, onClose }: {
  images: readonly GridImage[]; currentIndex: number; onSelect: (index:number)=>void; onClose: ()=>void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const dialog = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const closeHandler = useRef(onClose)
  closeHandler.current = onClose
  // Release focus and the body lock before FullscreenGallery takes both in its layout effect.
  useLayoutEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const root = document.getElementById('root')
    const madeRootInert = Boolean(root && !root.inert && !root.contains(dialog.current))
    const previousOverflow = document.body.style.overflow
    if (root && madeRootInert) root.inert = true
    document.body.style.overflow = 'hidden'
    close.current?.focus()
    const escape = (event:KeyboardEvent) => {
      if (event.key === 'Escape') {event.preventDefault();closeHandler.current()}
    }
    document.addEventListener('keydown',escape)
    return () => {
      document.removeEventListener('keydown',escape)
      if(root && madeRootInert) root.inert = false
      document.body.style.overflow = previousOverflow
      if(opener?.isConnected) opener.focus()
    }
  },[])
  if (typeof document === 'undefined') return null
  return createPortal(<div role="dialog" aria-modal="true" aria-label={t('travel:photoGallery.indexTitle')} ref={dialog}
    onKeyDown={event=>{
      if(event.key!=='Tab')return
      const controls=Array.from(dialog.current?.querySelectorAll('button:not([disabled])')??[]) as HTMLElement[]
      if(!controls.length)return
      const first=controls[0],last=controls[controls.length-1]
      if(event.shiftKey && document.activeElement===first){event.preventDefault();last.focus()}
      else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus()}
    }}
    style={{position:'fixed',inset:0,zIndex:1100,background:colors.overlay,display:'flex',alignItems:'center',justifyContent:'center',
      padding:16,overscrollBehavior:'contain',boxSizing:'border-box'}}>
    <div style={{width:'100%',maxWidth:960,maxHeight:'88dvh',overflowY:'auto',overscrollBehavior:'contain',
      background:colors.surface,color:colors.text,borderRadius:DESIGN_TOKENS.radii.lg,padding:12,boxSizing:'border-box'}}>
      <div style={{position:'sticky',top:0,zIndex:1,background:colors.surface,display:'flex',alignItems:'center',
        justifyContent:'space-between',gap:8,paddingBottom:8}}>
        <h2 style={{fontSize:18,margin:0}}>{t('travel:photoGallery.indexTitle')}</h2>
        <button ref={close} type="button" onClick={onClose} style={{minHeight:44,minWidth:44,cursor:'pointer',background:colors.surface,color:colors.text,border:`1px solid ${colors.border}`,borderRadius:DESIGN_TOKENS.radii.sm,padding:'0 10px'}}>
          {t('travel:photoGallery.close')}
        </button>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(min(126px,100%),1fr))',gap:8}}>
        {images.map((image,index)=>{
          const caption=image.caption?.trim()??''
          const label=t('travel:photoGallery.frame',{position:formatInteger(index+1),total:formatInteger(images.length)})
          const variant=buildResponsiveImagePropsFromMedia(image.media,{maxWidth:320,widths:[320],fit:'cover'})?.src
          const src=variant ?? image.thumb_url ?? image.url
          return <button key={index} type="button" aria-label={caption?`${label}: ${caption}`:label}
            aria-current={index===currentIndex?'true':undefined} disabled={!image.url}
            onClick={()=>onSelect(index)}
            style={{display:'flex',flexDirection:'column',alignItems:'stretch',minWidth:0,gap:4,padding:4,textAlign:'left',
              border:`2px solid ${index===currentIndex?colors.primary:colors.border}`,borderRadius:DESIGN_TOKENS.radii.md,
              background:colors.surface,color:colors.text,cursor:'pointer',minHeight:44}}>
            <ImageCardMedia src={src} width={160} height={96} fit="cover" loading="lazy" alt="" style={{width:'100%',maxWidth:160}}/>
            <span style={{fontWeight:600,fontSize:13}}>{label}</span>
            {caption&&<span style={{fontSize:12,overflowWrap:'anywhere'}}>{caption}</span>}
          </button>
        })}
      </div>
    </div>
  </div>,document.body)
}
