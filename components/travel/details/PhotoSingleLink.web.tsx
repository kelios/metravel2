import { useEffect, useState } from 'react'
import type { Travel } from '@/types/types'
import PhotoLinkButton from './PhotoLinkButton.web'
import { publicPhotoArticlePath, publicGalleryPhotoLink } from './travelPhotoLink'

export type PhotoSingleLinkProps = {
  photoArticle: Pick<Travel,'slug'|'publication_status'|'publish'|'moderation'>
  image: {url?: unknown; photoId?: unknown}
}

/** The one-photo hero has no interactive slider. Load only the copy action,
 * after the existing hero paint gate, without mounting a new slider. */
export default function PhotoSingleLink({photoArticle,image}:PhotoSingleLinkProps) {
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
  return link ? <PhotoLinkButton key={link} href={link}/> : null
}
