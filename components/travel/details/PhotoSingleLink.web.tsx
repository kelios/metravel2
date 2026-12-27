import { lazy, Suspense, useEffect, useState } from 'react'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { SupportedLocale } from '@/i18n/config'
import { TRAVEL_HERO_LAYERS } from './TravelDetailsHeroStyles'
import type { Travel } from '@/types/types'
import PhotoLinkButton from './PhotoLinkButton.web'
import { fullscreenArticlePhotoFrames, publicPhotoArticlePath, publicGalleryPhotoLink } from './travelPhotoLink'

const FullscreenGallery = lazy(() => import('@/components/travel/FullscreenGallery.web'))

export type PhotoSingleLinkProps = {
  photoArticle: Pick<Travel,'slug'|'publication_status'|'publish'|'moderation'>
  image: {url?: unknown; photoId?: unknown; caption?: unknown}
  viewer?: {
    visible: boolean
    onOpen: () => void
    onClose: () => void
    safetyAuthorId?: number | string | null
    authorName?: string | null
    authoredLocale?: SupportedLocale
  }
}

/** Keep the lone LCP photo in place. The viewer loads only upon activation. */
export default function PhotoSingleLink({photoArticle,image,viewer}:PhotoSingleLinkProps) {
  const { t } = useTranslation()
  const path=publicPhotoArticlePath(photoArticle)
  const [activePath,setActivePath]=useState<string|null>(null)
  useEffect(()=>{
    const update=()=>setActivePath(window.location.pathname===path?path:null)
    update()
    window.addEventListener('popstate',update)
    window.addEventListener('hashchange',update)
    return ()=>{
      window.removeEventListener('popstate',update)
      window.removeEventListener('hashchange',update)
    }
  },[path])
  const link=publicGalleryPhotoLink(activePath===path?path:null,[image],0)
  const [frame] = fullscreenArticlePhotoFrames(path, [image])
  return <>
    {viewer && frame && <>
      <button type="button" onClick={viewer.onOpen}
        aria-label={t('travel:components.travel.FullscreenGallery.prosmotr_fotografiy_vo_ves_ekran_63f790d9')}
        style={{position:'absolute',inset:0,border:0,background:'transparent',cursor:'zoom-in',outlineOffset:-3,
          zIndex:TRAVEL_HERO_LAYERS.sliderDuringSsgHandoff}}/>
      {viewer.visible && <Suspense fallback={null}>
        <FullscreenGallery visible images={[frame.image]} photoLinks={[link]} onClose={viewer.onClose}
          safetyAuthorId={viewer.safetyAuthorId} authorName={viewer.authorName} authoredLocale={viewer.authoredLocale}/>
      </Suspense>}
    </>}
    {link && <div style={{position:'absolute',top:12,right:12,zIndex:TRAVEL_HERO_LAYERS.favoriteToggle}}>
      <PhotoLinkButton key={link} href={link}/>
    </div>}
  </>
}
