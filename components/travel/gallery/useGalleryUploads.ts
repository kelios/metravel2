import { useLayoutEffect, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import { uploadImage } from '@/api/misc'
import { translate as i18nT } from '@/i18n'
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'
import { showToast } from '@/utils/toast'
import { classifyUploadFailure, confirmGallerySlot, resolveUploadResponse } from './galleryUpload'
import { resolveUploadTravelId } from './utils'
import type { GalleryFailure, GalleryItem, ImageGalleryComponentProps } from './types'

export function useGalleryOwner({ collection, idTravel }: ImageGalleryComponentProps) {
  const session = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope)
  const owner = useRef({ collection, idTravel, generation: 0 })
  // Preserve the draft during allocation of its first id. All other changes
  // retire the complete editor, including any open picker or confirmation.
  if (owner.current.collection !== collection || (owner.current.idTravel && owner.current.idTravel !== idTravel)) {
    owner.current.generation++
  }
  owner.current.collection = collection
  owner.current.idTravel = idTravel
  return { session, key: JSON.stringify([session, owner.current.generation]) }
}

type ServerPhoto = NonNullable<ReturnType<typeof resolveUploadResponse>>
type Options<T> = Pick<ImageGalleryComponentProps, 'collection' | 'idTravel' | 'resolveTravelId'> & {
  session: string | null
  maxImages: number
  images: GalleryItem[]
  setImages: Dispatch<SetStateAction<GalleryItem[]>>
  prepare: (file: T) => Promise<Blob>
  scheduleOrderSave: (baseline: GalleryItem[]) => void
  validationMessage?: (error: unknown) => string
  // Web permits cancelling even after dispatch. Keep its exact-id cleanup
  // independent of the local upload result and never replay a cancelled POST.
  cancelled?: (key: string) => boolean
  onDiscard?: (key: string) => void
  onTarget?: (key: string, travelId: string) => void
  onFailure?: (key: string, travelId: string) => void
  beforeSend?: () => (photo: ServerPhoto, key: string, travelId: string) => Promise<void>
}

export function useGalleryUploads<T>({
  session, collection, idTravel, resolveTravelId, maxImages, images, setImages, prepare,
  scheduleOrderSave, validationMessage, cancelled, onDiscard, onTarget, onFailure, beforeSend,
}: Options<T>) {
  const [progress, setProgress] = useState<{ current: number; total: number; fraction: number } | null>(null)
  const files = useRef(new Map<string, T>())
  const sequence = useRef(0)
  const busy = useRef(false)
  const mounted = useRef(false)
  const currentId = useRef(idTravel)
  const currentRows = useRef(images)
  const reorderKey = useRef<string | null>(null)
  const current = () => mounted.current && session !== null && getCatalogMatchScopeKey() === session
  useLayoutEffect(() => {
    mounted.current = true
    const retained = files.current
    return () => { mounted.current = false; retained.clear() }
  }, [])
  useLayoutEffect(() => {
    currentId.current = idTravel
    currentRows.current = images
    for (const key of files.current.keys()) {
      if (!images.some(item => item.id === key && (item.isUploading || item.failure === 'retry'))) files.current.delete(key)
    }
    const key = reorderKey.current
    if (!key || !idTravel) return
    const index = images.findIndex(item => item.stableKey === key && item.url)
    if (index < 0 && images.some(item => item.id === key && item.isUploading)) return
    reorderKey.current = null
    if (index < 0) return
    if (!images.slice(index + 1).some(item => item.url)) return
    // POST appends on the server. If order saving fails, roll back to that order.
    scheduleOrderSave([...images.filter((_, i) => i !== index), images[index]])
  }, [idTravel, images, scheduleOrderSave])

  const dismiss = (row: GalleryItem) => {
    if (!current() || !row.failure || !currentRows.current.includes(row) || busy.current) return
    files.current.delete(row.id)
    setImages(prev => prev.filter(item => item !== row))
  }

  const submit = async (selected: T[], replace?: GalleryItem) => {
    if (!current() || busy.current || !selected.length) return
    if (replace && (!currentRows.current.includes(replace) || !replace.failure
      || (replace.uploadTravelId && currentId.current && replace.uploadTravelId !== currentId.current))) return
    if (!replace && currentRows.current.length + selected.length > maxImages) {
      void showToast({ type: 'info', text1: i18nT('travel:components.travel.gallery.ImageGallery.maksimum_value1_izobrazheniy_73dec95a', { value1: maxImages }), position: 'bottom' })
      return
    }
    busy.current = true
    if (replace) files.current.delete(replace.id)
    const total = selected.length
    const slots = selected.map(() => {
      const id = `temp-${Date.now()}-${++sequence.current}`
      return { id, stableKey: id, url: '', isUploading: true }
    })
    setImages(prev => replace ? prev.map(row => row === replace ? slots[0] : row) : [...prev, ...slots])
    setProgress({ current: 0, total, fraction: 0 })
    try {
      let target = replace?.uploadTravelId || idTravel.trim()
      const active = () => current() && (!currentId.current || currentId.current === target)
      const discard = () => {
        if (!current()) return
        const keys = new Set(slots.map(slot => slot.id))
        keys.forEach(key => { files.current.delete(key); onDiscard?.(key) })
        setImages(prev => prev.filter(item => !keys.has(item.stableKey ?? item.id)))
      }
      for (const [index, slot] of slots.entries()) {
        if (!active()) { discard(); return }
        const key = slot.id
        if (cancelled?.(key)) continue
        const file = selected[index]
        const receive = beforeSend?.()
        let dispatched = false
        let preparing = true
        let finished = false
        const isCurrent = () => active() && !finished && (dispatched || !cancelled?.(key))
        const fail = (failure: GalleryFailure, error?: string) => {
          if (!preparing) onFailure?.(key, target)
          if (cancelled?.(key)) return
          if (failure === 'retry') files.current.set(key, file)
          setImages(prev => prev.map(row => row.id === key
            ? { ...row, isUploading: false, failure, error, uploadTravelId: target } : row))
        }
        try {
          const body = new FormData()
          body.append('file', await prepare(file))
          if (!active()) { discard(); return }
          if (cancelled?.(key)) continue
          // Resolving a new note id writes a draft. Wait for the first usable
          // file and never allocate another draft for the rest of the batch.
          if (!target) {
            target = await resolveUploadTravelId(idTravel, resolveTravelId) ?? ''
            if (!active()) { discard(); return }
            if (!target) {
              const pending = new Set(slots.slice(index).map(item => item.id))
              setImages(prev => prev.map(item => pending.has(item.id) && item.isUploading
                ? { ...item, isUploading: false, failure: 'failed' } : item))
              return
            }
            if (cancelled?.(key)) continue
          }
          onTarget?.(key, target)
          body.append('collection', collection)
          body.append('id', target)
          preparing = false
          const response = await uploadImage(body, fraction => {
            if (isCurrent()) setProgress({ current: index, total, fraction: (index + fraction) / total })
          }, { isCurrent, onDispatch: () => { dispatched = true } }, 'strict')
          dispatched = true
          if (!active()) { discard(); return }
          const photo = resolveUploadResponse(response, key)
          if (!photo) { fail('unknown'); continue }
          await receive?.(photo, key, target)
          if (!active()) { discard(); return }
          if (cancelled?.(key)) continue
          if (replace) reorderKey.current = key
          setImages(prev => confirmGallerySlot(prev, key, photo))
        } catch (error) {
          if (!active()) { discard(); return }
          fail(preparing ? 'replace' : classifyUploadFailure(error, dispatched),
            preparing ? validationMessage?.(error) : undefined)
        } finally {
          finished = true
          if (active()) setProgress({ current: index + 1, total, fraction: (index + 1) / total })
        }
      }
    } finally {
      busy.current = false
      if (current()) setProgress(null)
    }
  }

  const retry = (row: GalleryItem) => {
    const file = files.current.get(row.id)
    if (row.failure === 'retry' && file) void submit([file], row)
  }
  return { current, submit, retry, dismiss, progress }
}
