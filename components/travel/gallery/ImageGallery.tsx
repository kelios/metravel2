import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo, Suspense } from 'react'
import {
  View,
  Platform,
  Text,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native'

import { deleteImage } from '@/api/misc'
import { ApiError } from '@/api/client'
import { devError } from '@/utils/logger'
import { useThemedColors } from '@/hooks/useTheme'
import { useResponsiveWidth } from '@/hooks/useResponsive'
import { validateImageFile } from '@/utils/aiValidation'
import { HeicConversionError, prepareWebImageFileForUpload } from '@/utils/webImageUpload'

import type { GalleryItem, ImageGalleryComponentProps } from './types'
import safeLazy from '@/components/layout/safeLazy'
import { GalleryControlsFallback } from './GalleryControlsFallback'
import { GalleryGrid } from './GalleryGrid'
import { useGalleryOwner, useGalleryUploads } from './useGalleryUploads'
import { getGalleryOrderId, mergeGallerySlots, verifiedResponseId } from './galleryUpload'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import { DeleteAction } from './DeleteAction'
import { createGalleryStyles } from './styles'
import { restoreGalleryOrder, useGalleryOrderPersistence } from './useGalleryOrderPersistence'
import {
  buildApiPrefixedUrl,
  canonicalizeUrlForDedupe,
  dedupeGalleryItems,
  isBackendImageId,
  normalizeDisplayUrl,
  WEB_SUPPORTED_UPLOAD_EXTENSIONS,
} from './utils'
import { translate as i18nT } from '@/i18n'
import { showToast } from '@/utils/toast'
import { confirmAction } from '@/utils/confirmAction'
import { getPublicStalePayloadMeta } from '@/utils/publicStaleCache'


const WEB_SUPPORTED_UPLOAD_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
])

// #1148: the sole deferred dropzone entry supplies the bound web control.
// The lazy boundary and retry count remain unchanged.
const WebGalleryDropzoneControls = safeLazy(async () => ({
  default: (await import('@/components/travel/dropzoneVendor')).WebGalleryDropzoneControls,
}), 'WebGalleryDropzoneControls', { retries: 2 })

const awaitsPreview = (image: GalleryItem) =>
  Boolean(image.url) && !image.failure && !image.isUploading && !image.error && !image.hasLoaded

class GalleryValidationError extends Error {}

const getUploadErrorMessage = (error: unknown): string => {
  if (error instanceof GalleryValidationError && error.message) return error.message
  if (typeof HeicConversionError === 'function' && error instanceof HeicConversionError) {
    return i18nT('travel:components.travel.gallery.ImageGallery.ne_udalos_preobrazovat_heic_v_brauzere_popro_3f41a550')
  }

  if (error instanceof Error && error.message.trim()) {
    const message = error.message.trim()
    if (new RegExp(i18nT('travel:components.travel.gallery.ImageGallery.validationErrorPattern'), 'i').test(message)) {
      return message
    }
  }

  return i18nT('travel:components.travel.gallery.ImageGallery.etot_fayl_ne_udalos_dobavit_v_galereyu_3f2fef5f')
}

type UnconfirmedImage = { id: string; url: string; stableKey: string }
type GalleryRefreshTarget = { travelId: string; collection: string; draftOrigin: boolean; unresolvedDelete?: UnconfirmedImage }
type PendingUploadDelete = { travelId?: string; failed?: boolean; controller: AbortController }

// Display dedupe intentionally ignores origins, but a URL used to establish a
// destructive record identity must not. Relative and absolute URLs from the
// same service normalize identically; the display retry marker/hash are not
// part of the server image identity.
const strictImageUrlIdentity = (value: string): string => {
  const normalized = normalizeDisplayUrl(value)
  try {
    const parsed = new URL(normalized)
    if (!/^https?:$/i.test(parsed.protocol)) return normalized
    parsed.searchParams.delete('__retry')
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return normalized
  }
}

const mayBeServerImage = (image: GalleryItem) => (image.stableKey ?? image.id).startsWith('temp-')
  || /(?:^|\/)(?:gallery|uploads)(?:\/|$)/i.test(canonicalizeUrlForDedupe(image.url))

const OwnedImageGallery: React.FC<ImageGalleryComponentProps & { session: string | null }> = ({
  session,
  collection,
  idTravel,
  initialImages: initialImagesProp,
  maxImages = 10,
  onChange,
  resolveTravelId,
}) => {
  const colors = useThemedColors()
  const viewportWidth = useResponsiveWidth()
  const isMobileWeb = Platform.OS === 'web' && viewportWidth <= 767
  const styles = useMemo(
    () => createGalleryStyles(colors, isMobileWeb),
    [colors, isMobileWeb],
  )

  const [images, setImages] = useState<GalleryItem[]>([])
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())

  const [refreshTarget, setRefreshTarget] = useState<GalleryRefreshTarget | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const ownerRef = useRef({ travelId: idTravel, collection })
  ownerRef.current = { travelId: idTravel, collection }
  const mountedRef = useRef(true)
  const refreshControllerRef = useRef<AbortController | null>(null)
  const confirmationControllersRef = useRef(new Set<AbortController>())
  const isCurrentGallery = useCallback((target: { travelId: string; collection: string; draftOrigin: boolean }) => {
    const owner = ownerRef.current
    // First upload can create a draft while the parent is committing its id.
    return mountedRef.current && session === getCatalogMatchScopeKey() && owner.collection === target.collection
      && (owner.travelId === target.travelId || (target.draftOrigin && !owner.travelId))
  }, [session])
  useLayoutEffect(() => {
    mountedRef.current = true
    const confirmations = confirmationControllersRef.current
    return () => {
      mountedRef.current = false
      refreshControllerRef.current?.abort()
      confirmations.forEach(controller => controller.abort())
      confirmations.clear()
    }
  }, [])
  useEffect(() => {
    if (refreshTarget && !isCurrentGallery(refreshTarget)) {
      refreshControllerRef.current?.abort()
      refreshControllerRef.current = null
      setRefreshTarget(null)
      setIsRefreshing(false)
    }
  }, [collection, idTravel, isCurrentGallery, refreshTarget])

  const offerGalleryRefresh = useCallback((travelId: string, unresolvedDelete?: UnconfirmedImage) => {
    const target = { travelId, collection, draftOrigin: !idTravel, unresolvedDelete }
    if (collection === 'gallery' && isBackendImageId(travelId) && isCurrentGallery(target)) {
      setRefreshTarget(target)
    }
  }, [collection, idTravel, isCurrentGallery])

  const retryRef = useRef(new Set<string>())
  const lastReportedUrlsRef = useRef<string>('')
  const deletedKeysRef = useRef<Set<string>>(new Set())
  const deletedUrlsRef = useRef<Set<string>>(new Set())
  const imagesRef = useRef<GalleryItem[]>([])
  // A response can arrive before React commits the finalized tile. Retain the
  // exact server result until the images ref catches up with that commit.
  const resolvedUploadsRef = useRef(new Map<string, { id: string; url: string; shared: boolean; travelId: string }>())
  // A confirmation can outlive the transition from placeholder to server tile.
  const pendingUploadDeletesRef = useRef(new Map<string, PendingUploadDelete>())
  const replaceInput = useRef<HTMLInputElement | null>(null)
  const replacing = useRef<GalleryItem | null>(null)
  const loadTimeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const cameraInputRef = useRef<HTMLInputElement | null>(null)

  const hasErrors = useMemo(() => images.some((img) => img.error && !img.failure), [images])

  const selectableKeys = useMemo(
    () => images.filter((img) => !img.isUploading && !img.failure).map((img) => img.stableKey ?? img.id),
    [images],
  )
  const allSelected = useMemo(
    () => selectableKeys.length > 0 && selectableKeys.every((key) => selectedKeys.has(key)),
    [selectableKeys, selectedKeys],
  )
  const selectedKeysRef = useRef<Set<string>>(selectedKeys)
  useEffect(() => {
    selectedKeysRef.current = selectedKeys
  }, [selectedKeys])

  const handleToggleSelect = useCallback((stableKey: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(stableKey)) next.delete(stableKey)
      else next.add(stableKey)
      return next
    })
  }, [])

  const handleToggleSelectAll = useCallback(() => {
    setSelectedKeys((prev) => {
      if (selectableKeys.length > 0 && selectableKeys.every((key) => prev.has(key))) {
        return new Set()
      }
      return new Set(selectableKeys)
    })
  }, [selectableKeys])

  const reportGalleryItems = useCallback(
    (nextImages: GalleryItem[]) => {
      if (!onChange) return

      const items = nextImages
        .filter((img) => !img.isUploading)
        .map((img) => ({
          id: img.id,
          url: img.url,
          caption: img.caption ?? '',
        }))
        .filter((img) => typeof img.url === 'string' && img.url.trim().length > 0)

      const signature = items.map((img) => `${String(img.id ?? '')}:${img.url}:${img.caption}`).join('|')
      if (signature === lastReportedUrlsRef.current) return
      lastReportedUrlsRef.current = signature
      onChange(items)
    },
    [onChange],
  )

  const keyOfImage = useCallback((img: GalleryItem) => String(img.stableKey ?? img.id), [])
  const { scheduleOrderSave } = useGalleryOrderPersistence<GalleryItem>({
    collection,
    travelId: idTravel,
    getItems: useCallback(() => imagesRef.current, []),
    getBackendId: getGalleryOrderId,
    onRollback: useCallback((order: GalleryItem[]) => {
      const next = restoreGalleryOrder(imagesRef.current, order, keyOfImage)
      imagesRef.current = next
      reportGalleryItems(next)
      setImages(next)
    }, [keyOfImage, reportGalleryItems]),
  })

  const validateUploadFile = useCallback((file: File): string | null => {
    if (!file) {
      return i18nT('travel:components.travel.gallery.ImageGallery.fayl_ne_vybran_5fd5f77a')
    }

    if (file.size === 0) {
      return i18nT('travel:components.travel.gallery.ImageGallery.fayl_pustoy_d0df2edc')
    }

    const normalizedType = String(file.type || '').toLowerCase()
    const normalizedName = String(file.name || '').toLowerCase()
    const hasSupportedExtension = WEB_SUPPORTED_UPLOAD_EXTENSIONS.some((ext) => normalizedName.endsWith(ext))

    if (Platform.OS === 'web' && !WEB_SUPPORTED_UPLOAD_TYPES.has(normalizedType) && !hasSupportedExtension) {
      return i18nT('travel:components.travel.gallery.ImageGallery.etot_format_poka_ne_zagruzhaetsya_v_veb_gale_588b2eb4')
    }

    if (Platform.OS !== 'web') {
      const validation = validateImageFile(file)
      if (!validation.valid) {
        return validation.error || i18nT('travel:components.travel.gallery.ImageGallery.uploadError')
      }
    }

    return null
  }, [])

  useEffect(() => {
    setImages((prev) => {
      const prevBackendByUrl = new Map<string, GalleryItem>()
      const prevIdentity = new Map<string, GalleryItem>()
      const prevLoadedByUrl = new Map<string, boolean>()
      for (const item of prev) {
        if (!item?.url) continue
        const canonical = canonicalizeUrlForDedupe(item.url)
        const identity = strictImageUrlIdentity(item.url)
        if (!item.isUploading) prevIdentity.set(`${item.id}:${identity}`, item)
        if (item.hasLoaded) {
          prevLoadedByUrl.set(canonical, true)
        }
        if (isBackendImageId(item.id)) {
          prevBackendByUrl.set(identity, item)
        }
      }

      const nextFromProps = (initialImagesProp ?? []).map((img) => ({
        ...img,
        // Form state deliberately carries only id/url/caption. Recover the
        // local key only for the same row, never from a URL alone.
        stableKey: prevIdentity.get(`${img.id}:${strictImageUrlIdentity(img.url)}`)?.stableKey
          ?? img.stableKey ?? String(img.id),
        url: normalizeDisplayUrl(img.url),
        isUploading: false,
        uploadProgress: 0,
        error: null,
        hasLoaded: prevLoadedByUrl.get(canonicalizeUrlForDedupe(normalizeDisplayUrl(img.url))) ?? false,
      }))

      const upgradedFromProps = nextFromProps.map((img) => {
        if (isBackendImageId(img.id)) return img
        const known = prevBackendByUrl.get(strictImageUrlIdentity(img.url))
        if (!known) return img
        return {
          ...img,
          id: known.id,
          stableKey: known.stableKey ?? known.id,
        }
      })

      const filteredFromProps = upgradedFromProps.filter((img) => {
        const key = String(img.stableKey ?? img.id)
        if (deletedKeysRef.current.has(key) || (isBackendImageId(img.id) && deletedKeysRef.current.has(String(img.id)))) return false
        const canonical = canonicalizeUrlForDedupe(img.url)
        if (canonical && deletedUrlsRef.current.has(canonical)) return false
        return true
      })

      return dedupeGalleryItems(mergeGallerySlots(prev, filteredFromProps, idTravel))
    })
    setIsInitialLoading(false)
  }, [initialImagesProp, idTravel])

  useLayoutEffect(() => {
    imagesRef.current = images
    for (const key of resolvedUploadsRef.current.keys()) {
      if (!pendingUploadDeletesRef.current.has(key)
        && !images.some(item => keyOfImage(item) === key && item.isUploading)) {
        resolvedUploadsRef.current.delete(key)
      }
    }
  }, [images, keyOfImage])

  useEffect(() => {
    reportGalleryItems(images)
  }, [images, reportGalleryItems])

  // Убираем из выделения ключи, которых больше нет в галерее (удалены/заменены),
  // чтобы счётчик «выбрано» и «выбрать все» не рассинхронизировались.
  useEffect(() => {
    setSelectedKeys((prev) => {
      if (prev.size === 0) return prev
      const present = new Set(images.map((img) => img.stableKey ?? img.id))
      let changed = false
      const next = new Set<string>()
      prev.forEach((key) => {
        if (present.has(key)) next.add(key)
        else changed = true
      })
      return changed ? next : prev
    })
  }, [images])

  const cleanupCancelledUpload = useCallback(async (result: { id: string; url: string; shared: boolean }) => {
    // An upload API may deduplicate against another tile. Never delete that
    // existing record; nor guess an id from a path that may contain a travel id.
    if (result.shared) return true
    if (!isBackendImageId(result.id)) return false
    const canonical = canonicalizeUrlForDedupe(result.url)
    deletedKeysRef.current.add(result.id)
    if (canonical) deletedUrlsRef.current.add(canonical)
    try {
      await deleteImage(result.id)
      return true
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return true
      devError('Cancelled gallery upload cleanup failed:', error)
      // Do not resurrect from the response. Permit a later authoritative
      // gallery refresh to show the unresolved server state for retry.
      deletedKeysRef.current.delete(result.id)
      if (canonical) deletedUrlsRef.current.delete(canonical)
      return false
    }
  }, [])

  // A timed-out POST or DELETE has an unknown outcome. Re-read only the
  // gallery of this article, never invent a server id or issue another DELETE.
  // Existing local captions/order and active uploads are not overwritten.
  const refreshUnknownGallery = useCallback(async () => {
    if (!refreshTarget || !isCurrentGallery(refreshTarget) || refreshControllerRef.current) return
    const controller = new AbortController()
    refreshControllerRef.current = controller
    setIsRefreshing(true)
    const active = () => !controller.signal.aborted && isCurrentGallery(refreshTarget)
    try {
      const { fetchTravel } = await import('@/api/travelDetailsQueries')
      if (!active()) return
      const fresh = await fetchTravel(Number(refreshTarget.travelId), { forceRefresh: true, signal: controller.signal })
      if (!active()) return
      if (String(fresh.id) !== refreshTarget.travelId || !Array.isArray(fresh.gallery) || getPublicStalePayloadMeta(fresh)) {
        throw new Error('Gallery refresh did not return a fresh matching article')
      }
      const rows = fresh.gallery.flatMap((item): GalleryItem[] => {
        const recordId = typeof item === 'object' && item ? verifiedResponseId(item.id) : null
        if (!item || typeof item !== 'object' || !recordId || typeof item.url !== 'string' || !item.url.trim()) {
          const url = typeof item === 'string' ? item : item?.url
          if (url && imagesRef.current.some(image => strictImageUrlIdentity(image.url) === strictImageUrlIdentity(url))) return []
          // A legacy row without a confirmed id must not become a destructive
          // action whose fallback guesses the id from the URL.
          throw new Error('Gallery refresh returned an unidentified image')
        }
        return [{ id: recordId, stableKey: recordId, url: normalizeDisplayUrl(item.url), caption: item.caption ?? '', isUploading: false }]
      })
      const unresolved = refreshTarget.unresolvedDelete
      const unresolvedUrl = unresolved ? strictImageUrlIdentity(unresolved.url) : null
      const unresolvedDisplayUrl = unresolved ? canonicalizeUrlForDedupe(unresolved.url) : null
      const matching = unresolvedUrl ? fresh.gallery.filter(item => {
        const url = typeof item === 'string' ? item : item?.url
        if (typeof url !== 'string') return false
        const identity = strictImageUrlIdentity(url)
        if (identity === unresolvedUrl) return true
        // The same display path on another origin does not prove either a
        // matching record or authoritative absence. Keep the row for retry.
        if (canonicalizeUrlForDedupe(url) === unresolvedDisplayUrl) {
          throw new Error('Gallery refresh returned a different URL origin')
        }
        return false
      }) : []
      const verified = matching.length === 1 ? rows.find(row => strictImageUrlIdentity(row.url) === unresolvedUrl) : undefined
      if (matching.length && (matching.length !== 1 || !verified
        || rows.filter(row => row.id === verified.id).length !== 1)) {
        throw new Error('Gallery refresh returned an ambiguous image identity')
      }
      const isUnresolved = (item: GalleryItem) => unresolved && keyOfImage(item) === unresolved.stableKey
        && item.id === unresolved.id && strictImageUrlIdentity(item.url) === unresolvedUrl
      if (unresolvedDisplayUrl && matching.length === 0 && imagesRef.current.some(isUnresolved)) {
        // The fresh full gallery confirms absence; keep stale prop echoes out.
        deletedUrlsRef.current.add(unresolvedDisplayUrl)
      }
      setImages(prev => {
        if (!active()) return prev
        // A confirmed identity can be retried explicitly; never auto-delete a
        // row discovered by refresh. Preserve its local caption/order.
        const reconciled = unresolved ? (verified
          ? prev.map(item => isUnresolved(item) ? { ...item, id: verified.id, url: verified.url } : item)
          : prev.filter(item => !isUnresolved(item))) : prev
        const knownIds = new Set(reconciled.map(item => String(item.id)))
        const knownUrls = new Set(reconciled.map(item => canonicalizeUrlForDedupe(item.url)).filter(Boolean))
        return dedupeGalleryItems([...reconciled, ...rows.filter(row => {
          const canonical = canonicalizeUrlForDedupe(row.url)
          return !knownIds.has(row.id) && !knownUrls.has(canonical)
            && !deletedKeysRef.current.has(row.id) && !deletedUrlsRef.current.has(canonical)
        })])
      })
      setRefreshTarget(current => current === refreshTarget ? null : current)
    } catch (error) {
      if (active()) {
        devError('Gallery reconciliation failed:', error)
        void showToast({ type: 'error', text1: i18nT('common:gallery.refreshFailed'), position: 'bottom' })
      }
    } finally {
      if (refreshControllerRef.current === controller) {
        refreshControllerRef.current = null
        if (active()) setIsRefreshing(false)
      }
    }
  }, [isCurrentGallery, keyOfImage, refreshTarget])

  const showCancelledCleanupFailed = useCallback((targetTravelId: string) => {
    if (!isCurrentGallery({ travelId: targetTravelId, collection, draftOrigin: !idTravel })) return
    offerGalleryRefresh(targetTravelId)
    void showToast({
      type: 'error',
      text1: i18nT('travel:components.travel.ImageGalleryComponent.errorTitle'),
      text2: i18nT('travel:components.travel.ImageGalleryComponent.deleteFailed'),
      position: 'bottom',
    })
  }, [collection, idTravel, isCurrentGallery, offerGalleryRefresh])

  const uploads = useGalleryUploads<File>({
    session, collection, idTravel, resolveTravelId, maxImages, images, setImages, scheduleOrderSave,
    prepare: async file => {
      const error = validateUploadFile(file)
      if (error) throw new GalleryValidationError(error)
      const prepared = await prepareWebImageFileForUpload(file)
      const validation = validateImageFile(prepared)
      if (!validation.valid) throw new GalleryValidationError(validation.error)
      return prepared
    },
    validationMessage: getUploadErrorMessage,
    cancelled: key => deletedKeysRef.current.has(key),
    onDiscard: key => {
      pendingUploadDeletesRef.current.get(key)?.controller.abort()
      resolvedUploadsRef.current.delete(key)
      deletedKeysRef.current.add(key)
    },
    onTarget: (key, travelId) => {
      const pending = pendingUploadDeletesRef.current.get(key)
      if (pending) pending.travelId = travelId
    },
    onFailure: (key, travelId) => {
      const pending = pendingUploadDeletesRef.current.get(key)
      if (pending) { pending.failed = true; pending.travelId = travelId }
      if (deletedKeysRef.current.has(key)) showCancelledCleanupFailed(travelId)
    },
    beforeSend: () => {
      const knownBefore = [...imagesRef.current, ...resolvedUploadsRef.current.values()]
      return async ({ id: uploadedId, url: finalUrl }, stableKey, targetTravelId) => {
        const result = {
          id: String(uploadedId),
          url: finalUrl,
          travelId: targetTravelId,
          shared: [...knownBefore, ...imagesRef.current, ...resolvedUploadsRef.current.values()].some(item =>
            (isBackendImageId(String(uploadedId)) && String(item.id) === String(uploadedId))
            || (Boolean(item.url) && canonicalizeUrlForDedupe(item.url) === canonicalizeUrlForDedupe(finalUrl))
          ),
        }
        // Another upload can begin sharing an earlier result while that
        // result's delete dialog remains open. Do not delete the record
        // from either confirmation once sharing is known.
        for (const [otherKey, other] of resolvedUploadsRef.current) {
          if (otherKey !== stableKey && (
            (isBackendImageId(result.id) && result.id === other.id)
            || (Boolean(other.url) && canonicalizeUrlForDedupe(other.url) === canonicalizeUrlForDedupe(result.url))
          )) {
            resolvedUploadsRef.current.set(otherKey, { ...other, shared: true })
          }
        }
        if (deletedKeysRef.current.has(stableKey)) {
          if (!(await cleanupCancelledUpload(result))) showCancelledCleanupFailed(targetTravelId)
          return
        }
        resolvedUploadsRef.current.set(stableKey, result)
      }
    },
  })
  const batchUploadProgress = uploads.progress
  const confirmedCount = images.filter(item => item.url && !item.isUploading).length

  const handleCameraInputChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.currentTarget.files ?? [])
      event.currentTarget.value = ''
      if (files.length > 0) {
        void uploads.submit(files)
      }
    },
    [uploads],
  )

  // Плитка убирается сразу, но удаление не «оптимистичное навсегда»: если сервер
  // фото не удалил (кроме 404 — его уже нет), плитка возвращается на своё место,
  // иначе автор считал бы удалённым фото, которое осталось в статье (#3214).
  const deleteByStableKey = useCallback(async (expected: GalleryItem, pending?: PendingUploadDelete): Promise<boolean> => {
    if (!mountedRef.current) return false
    const stableKey = keyOfImage(expected)
    const snapshot = imagesRef.current
    const index = snapshot.findIndex((img) => keyOfImage(img) === stableKey)
    const imageToDelete = index >= 0 ? snapshot[index] : null
    const resolved = pending ? resolvedUploadsRef.current.get(stableKey) : undefined
    const sameIdentity = (item: GalleryItem, target: { id: string; url: string }) =>
      String(item.id) === String(target.id)
      && strictImageUrlIdentity(item.url) === strictImageUrlIdentity(target.url)
    const refresh = (travelId = ownerRef.current.travelId) => offerGalleryRefresh(travelId)

    if (pending) {
      if (resolved && !isCurrentGallery({ travelId: resolved.travelId, collection, draftOrigin: !idTravel })) return false
      // A server deduplication can turn this placeholder into an existing tile.
      // Cancel only the placeholder, not the existing photo or its URL.
      if (resolved?.shared) {
        if (imageToDelete?.isUploading) deletedKeysRef.current.add(stableKey)
        setImages(prev => prev.filter(img => keyOfImage(img) !== stableKey || !img.isUploading))
        return true
      }
      if (imageToDelete && !sameIdentity(imageToDelete, expected)
        && !(resolved && sameIdentity(imageToDelete, resolved))) {
        refresh(resolved?.travelId ?? pending.travelId)
        return false
      }
      // Confirmed cancellation also fences a response that has not yet committed.
      deletedKeysRef.current.add(stableKey)
      // The id is the record: a save response can echo it under another URL.
      setImages(prev => prev.filter(img => keyOfImage(img) !== stableKey && String(img.id) !== resolved?.id))
      if (resolved) {
        const cleaned = await cleanupCancelledUpload(resolved)
        if (!cleaned) refresh(resolved.travelId)
        return cleaned
      }
      if (pending.failed) {
        refresh(pending.travelId)
        return false
      }
      if (imageToDelete && !imageToDelete.isUploading && !imageToDelete.error) {
        refresh(pending.travelId)
        return false
      }
      return true
    }

    // A changed/missing row is not a successful deletion. Legacy indices may
    // point at another image after prop sync or reordering.
    if (!imageToDelete || !sameIdentity(imageToDelete, expected)) {
      refresh()
      return false
    }

    const canonicalUrl = canonicalizeUrlForDedupe(imageToDelete.url)
    const deleteId = verifiedResponseId(imageToDelete.id)
    // URL path segments can denote a travel id, not an image record. Retain
    // an unidentified server-shaped row until a fresh authoritative read,
    // without setting a URL fence or guessing a destructive id.
    if (!deleteId && canonicalUrl && mayBeServerImage(imageToDelete)) {
      offerGalleryRefresh(ownerRef.current.travelId, { id: imageToDelete.id, url: imageToDelete.url, stableKey })
      return false
    }
    // Legacy indices are not stable identities: after prop sync legacy-0 may
    // refer to an adjacent photo. Fence its URL, not a recycled index.
    if (stableKey.startsWith('temp-') || !canonicalUrl) deletedKeysRef.current.add(stableKey)
    if (canonicalUrl) deletedUrlsRef.current.add(canonicalUrl)
    setImages((prev) => prev.filter((img) => keyOfImage(img) !== stableKey))
    if (!deleteId) return true
    deletedKeysRef.current.add(deleteId)
    try {
      await deleteImage(deleteId)
      return true
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return true
      devError('Gallery delete request failed:', error)
      if (!mountedRef.current) return false
      deletedKeysRef.current.delete(stableKey)
      deletedKeysRef.current.delete(deleteId)
      if (canonicalUrl) deletedUrlsRef.current.delete(canonicalUrl)
      setImages((prev) => {
        if (prev.some((img) => keyOfImage(img) === stableKey)) return prev
        const next = [...prev]
        next.splice(Math.min(index, next.length), 0, imageToDelete)
        return dedupeGalleryItems(next)
      })
      return false
    }
  }, [cleanupCancelledUpload, collection, idTravel, isCurrentGallery, keyOfImage, offerGalleryRefresh])

  const showDeleteFailed = useCallback(() => {
    void showToast({
      type: 'error',
      text1: i18nT('travel:components.travel.ImageGalleryComponent.errorTitle'),
      text2: i18nT('travel:components.travel.ImageGalleryComponent.deleteFailed'),
      position: 'bottom',
    })
  }, [])

  const handleDeleteImage = useCallback(async (stableKey: string) => {
    const target = imagesRef.current.find(img => keyOfImage(img) === stableKey)
    if (!target || pendingUploadDeletesRef.current.has(stableKey)) return
    const controller = new AbortController()
    confirmationControllersRef.current.add(controller)
    const pending: PendingUploadDelete | undefined = target.isUploading ? { controller } : undefined
    if (pending) pendingUploadDeletesRef.current.set(stableKey, pending)
    try {
      const confirmed = await confirmAction({
        title: i18nT('travel:components.travel.gallery.ImageGallery.udalenie_izobrazheniya_f8f83382'),
        message: i18nT('travel:components.travel.gallery.ImageGallery.vy_uvereny_chto_hotite_udalit_eto_izobrazhen_6f7f41ae'),
        confirmText: i18nT('common:action.delete'),
        cancelText: i18nT('common:action.cancel'),
        signal: controller.signal,
      })
      if (!confirmed || !mountedRef.current || controller.signal.aborted) return
      if (!(await deleteByStableKey(target, pending)) && mountedRef.current) showDeleteFailed()
    } finally {
      confirmationControllersRef.current.delete(controller)
      if (pending) {
        pendingUploadDeletesRef.current.delete(stableKey)
        if (!imagesRef.current.some(img => keyOfImage(img) === stableKey && img.isUploading)) {
          resolvedUploadsRef.current.delete(stableKey)
        }
      }
    }
  }, [deleteByStableKey, keyOfImage, showDeleteFailed])

  const handleMoveImage = useCallback((stableKey: string, direction: -1 | 1) => {
    const current = imagesRef.current
    const fromIndex = current.findIndex((img) => (img.stableKey ?? img.id) === stableKey)
    if (fromIndex < 0) return

    const toIndex = fromIndex + direction
    if (toIndex < 0 || toIndex >= current.length) return

    const next = [...current]
    const [moved] = next.splice(fromIndex, 1)
    next.splice(toIndex, 0, moved)

    imagesRef.current = next
    reportGalleryItems(next)
    setImages(next)
    scheduleOrderSave(current)
  }, [reportGalleryItems, scheduleOrderSave])

  const handleCaptionChange = useCallback((stableKey: string, caption: string) => {
    const next = imagesRef.current.map((img) =>
      (img.stableKey ?? img.id) === stableKey ? { ...img, caption } : img,
    )
    imagesRef.current = next
    setImages(next)
    reportGalleryItems(next)
  }, [reportGalleryItems])

  const DeleteActionComponent = useMemo(() => DeleteAction, [])

  const handleImageError = useCallback((stableKey: string, currentUrl: string) => {
    if (retryRef.current.has(stableKey)) {
      setImages((prev) =>
        prev.map((img) =>
          (img.stableKey ?? img.id) === stableKey ? { ...img, isUploading: false, error: i18nT('travel:components.travel.gallery.ImageGallery.oshibka_zagruzki_178f1fc0') } : img,
        ),
      )
      return
    }

    const fallback = buildApiPrefixedUrl(currentUrl)
    if (fallback) {
      retryRef.current.add(stableKey)
      setImages((prev) =>
        prev.map((img) =>
          (img.stableKey ?? img.id) === stableKey ? { ...img, url: fallback, isUploading: false, error: null } : img,
        ),
      )
      return
    }

    retryRef.current.add(stableKey)
    setImages((prev) =>
      prev.map((img) =>
        (img.stableKey ?? img.id) === stableKey ? { ...img, isUploading: false, error: i18nT('travel:components.travel.gallery.ImageGallery.oshibka_zagruzki_178f1fc0') } : img,
      ),
    )
  }, [])

  const handleImageLoad = useCallback((stableKey: string) => {
    retryRef.current.delete(stableKey)
    setImages((prev) =>
      prev.map((img) =>
        (img.stableKey ?? img.id) === stableKey ? { ...img, error: null, isUploading: false, hasLoaded: true } : img,
      ),
    )
  }, [])

  // Per-stableKey load-timeout: создаём таймер только для элементов, у которых его
  // ещё нет, и чистим индивидуально, когда элемент загрузился/ошибся/удалён.
  // Раньше эффект пересоздавал ВСЕ таймеры на любое изменение images, бесконечно
  // перезапуская 45/60с отсчёт — медленная картинка могла никогда не таймаутить.
  useEffect(() => {
    const timers = loadTimeoutsRef.current
    const pendingKeys = new Set<string>()

    images
      .filter(awaitsPreview)
      .forEach((img) => {
        const stableKey = img.stableKey ?? img.id
        pendingKeys.add(stableKey)
        if (timers.has(stableKey)) return

        const isBlobUrl = /^(blob:|data:)/i.test(img.url)
        const timeout = isBlobUrl ? 60000 : 45000

        const timer = setTimeout(() => {
          timers.delete(stableKey)
          setImages((prev) =>
            prev.map((item) => {
              if ((item.stableKey ?? item.id) !== stableKey) return item
              if (!awaitsPreview(item)) return item
              return { ...item, error: i18nT('travel:components.travel.gallery.ImageGallery.oshibka_zagruzki_178f1fc0'), isUploading: false }
            }),
          )
        }, timeout)
        timers.set(stableKey, timer)
      })

    // Снимаем таймеры для элементов, которые больше не «в ожидании» (загрузились/ошиблись/удалены).
    timers.forEach((timer, key) => {
      if (!pendingKeys.has(key)) {
        clearTimeout(timer)
        timers.delete(key)
      }
    })
  }, [images])

  useEffect(() => {
    const timers = loadTimeoutsRef.current
    return () => {
      timers.forEach(clearTimeout)
      timers.clear()
    }
  }, [])

  const handleDeleteSelected = useCallback(async () => {
    const targets = imagesRef.current.filter(img => selectedKeysRef.current.has(keyOfImage(img)))
    if (targets.length === 0) return
    const confirmed = await confirmAction({
      title: i18nT('travel:components.travel.gallery.ImageGallery.batchDeleteTitle'),
      message: i18nT('travel:components.travel.gallery.ImageGallery.batchDeleteMessage', { value1: targets.length }),
      confirmText: i18nT('common:action.delete'),
      cancelText: i18nT('common:action.cancel'),
    })
    if (!confirmed || !mountedRef.current) return
    let failed = false
    for (const target of targets) {
      if (!(await deleteByStableKey(target))) failed = true
    }
    if (!mountedRef.current) return
    setSelectedKeys(new Set())
    if (failed) showDeleteFailed()
  }, [deleteByStableKey, keyOfImage, showDeleteFailed])

  return (
    <View style={styles.container}>
      {Platform.OS === 'web' ? (
        <>
          <input
            ref={replaceInput} type="file" accept="image/*" style={{ display: 'none' }}
            data-testid="gallery-replace-input"
            onChange={event => {
              const file = event.currentTarget.files?.[0]
              const target = replacing.current
              replacing.current = null
              event.currentTarget.value = ''
              if (file && target) void uploads.submit([file], target)
            }}
          />
          {isMobileWeb ? (
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleCameraInputChange}
              disabled={batchUploadProgress !== null || images.length >= maxImages}
              data-testid="gallery-mobile-camera-input"
              style={{ display: 'none' }}
            />
          ) : null}
          <Suspense
            fallback={
              <GalleryControlsFallback
                styles={styles}
                colors={colors}
                imagesCount={images.length}
                confirmedCount={confirmedCount}
                maxImages={maxImages}
                isMobileWeb={isMobileWeb}
                batchUploadProgress={batchUploadProgress}
                hasErrors={hasErrors}
                selectableCount={selectableKeys.length}
                selectedCount={selectedKeys.size}
                allSelected={allSelected}
                onTakePhoto={() => cameraInputRef.current?.click()}
                onToggleSelectAll={handleToggleSelectAll}
                onDeleteSelected={handleDeleteSelected}
              />
            }
          >
            <WebGalleryDropzoneControls
              styles={styles}
              colors={colors}
              imagesCount={images.length}
              confirmedCount={confirmedCount}
              maxImages={maxImages}
              isMobileWeb={isMobileWeb}
              isUploading={batchUploadProgress !== null}
              batchUploadProgress={batchUploadProgress}
              hasErrors={hasErrors}
              selectableCount={selectableKeys.length}
              selectedCount={selectedKeys.size}
              allSelected={allSelected}
              onFiles={files => { void uploads.submit(files) }}
              onTakePhoto={() => cameraInputRef.current?.click()}
              onToggleSelectAll={handleToggleSelectAll}
              onDeleteSelected={handleDeleteSelected}
            />
          </Suspense>
        </>
      ) : null}

      {refreshTarget && isCurrentGallery(refreshTarget) ? (
        <View style={styles.batchActionsRow}>
          <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>
            {i18nT('common:gallery.unknownUploadState')}
          </Text>
          <TouchableOpacity
            testID="gallery-refresh-unknown"
            accessibilityRole="button"
            accessibilityState={{ disabled: isRefreshing, busy: isRefreshing }}
            disabled={isRefreshing}
            onPress={() => void refreshUnknownGallery()}
            style={styles.batchActionButton}
          >
            {isRefreshing ? <ActivityIndicator size="small" color={colors.text} /> : null}
            <Text style={[styles.batchActionButtonText, { color: colors.text }]}>{i18nT('common:gallery.refreshList')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <GalleryGrid
        recovery={{
          busy: !!batchUploadProgress,
          retry: uploads.retry,
          dismiss: uploads.dismiss,
          replace: item => { replacing.current = item; replaceInput.current?.click() },
        }}
        styles={styles}
        colors={colors}
        isInitialLoading={isInitialLoading}
        images={images}
        onDelete={handleDeleteImage}
        onMove={handleMoveImage}
        onImageError={handleImageError}
        onImageLoad={handleImageLoad}
        onCaptionChange={handleCaptionChange}
        selectedKeys={selectedKeys}
        onToggleSelect={handleToggleSelect}
        isMobileWeb={isMobileWeb}
        DeleteAction={DeleteActionComponent}
      />

    </View>
  )
}

const ImageGallery: React.FC<ImageGalleryComponentProps> = props => {
  const { key, session } = useGalleryOwner(props)
  return <OwnedImageGallery key={key} session={session} {...props} />
}

export default React.memo(ImageGallery)
