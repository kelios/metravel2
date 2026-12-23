import React, { useState, useEffect, useCallback, useRef, useMemo, Suspense } from 'react'
import {
  View,
  Platform,
  Text,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native'
import type { FileRejection } from 'react-dropzone'

import { uploadImage, deleteImage } from '@/api/misc'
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
import { DeleteAction } from './DeleteAction'
import { createGalleryStyles } from './styles'
import { restoreGalleryOrder, useGalleryOrderPersistence } from './useGalleryOrderPersistence'
import {
  buildApiPrefixedUrl,
  canonicalizeUrlForDedupe,
  dedupeGalleryItems,
  extractBackendImageIdFromUrl,
  isBackendImageId,
  normalizeDisplayUrl,
  resolveUploadTravelId,
  WEB_SUPPORTED_UPLOAD_EXTENSIONS,
} from './utils'
import { translate as i18nT } from '@/i18n'
import { showToast } from '@/utils/toast'
import { confirmAction } from '@/utils/confirmAction'
import { getPublicStalePayloadMeta } from '@/utils/publicStaleCache'


interface UploadImageResponse {
  url?: unknown
  path?: unknown
  file_url?: unknown
  id?: unknown
  caption?: unknown
  data?: { url?: unknown; id?: unknown; caption?: unknown }
  [key: string]: unknown
}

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

// #1148: dropzone-хук и accept-карта живут в WebGalleryDropzoneControls,
// который грузится через React.lazy. Вендор приходит из dropzoneVendor —
// единственной точки sync-импорта react-dropzone (канон #765/leafletVendor):
// прямой sync-импорт здесь или в WebDropzoneView делал вендора достижимым из
// двух async-чанков, и Metro хойстил его обратно в web-__common.
// safeLazy вместо сырого React.lazy: переживает транзиентный отказ Metro
// async-require при гидратации, иначе контролы остались бы пустыми.
const WebGalleryDropzoneControls = safeLazy(async () => {
  const [vendor, mod] = await Promise.all([
    import('@/utils/dropzoneVendor'),
    import('./WebGalleryDropzoneControls'),
  ])
  return { default: mod.createWebGalleryDropzoneControls(vendor.useDropzone) }
}, 'WebGalleryDropzoneControls', { retries: 2 })

const createRejectedGalleryItem = (
  file: File,
  index: number,
  fallbackMessage = i18nT('travel:components.travel.gallery.ImageGallery.etot_fayl_ne_udalos_dobavit_v_galereyu_3f2fef5f'),
): GalleryItem => {
  const tempId = `invalid-${Date.now()}-${index}-${String(file.name || 'file')}`

  return {
    id: tempId,
    stableKey: tempId,
    url: '',
    isUploading: false,
    uploadProgress: 0,
    error: fallbackMessage,
    hasLoaded: false,
  }
}

const getDropRejectionError = (rejection: FileRejection): string => {
  if (rejection.errors.some((error) => error.code === 'file-invalid-type')) {
    return i18nT('travel:components.travel.gallery.ImageGallery.etot_format_poka_ne_zagruzhaetsya_v_veb_gale_588b2eb4')
  }

  if (rejection.errors.some((error) => error.code === 'file-too-large')) {
    const validation = validateImageFile(rejection.file)
    return validation.error || i18nT('travel:components.travel.gallery.ImageGallery.fileTooLarge')
  }

  const validation = validateImageFile(rejection.file)
  return validation.error || i18nT('travel:components.travel.gallery.ImageGallery.fileRejected')
}

const getUploadErrorMessage = (error: unknown): string => {
  if (typeof HeicConversionError === 'function' && error instanceof HeicConversionError) {
    return i18nT('travel:components.travel.gallery.ImageGallery.ne_udalos_preobrazovat_heic_v_brauzere_popro_3f41a550')
  }

  if (error instanceof Error && error.message.trim()) {
    const message = error.message.trim()
    if (new RegExp(i18nT('travel:components.travel.gallery.ImageGallery.validationErrorPattern'), 'i').test(message)) {
      return message
    }
  }

  return i18nT('travel:components.travel.gallery.ImageGallery.oshibka_zagruzki_178f1fc0')
}

const ImageGallery: React.FC<ImageGalleryComponentProps> = ({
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
  const [batchUploadProgress, setBatchUploadProgress] = useState<{ current: number; total: number } | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())

  const [refreshTarget, setRefreshTarget] = useState<{ travelId: string; collection: string; draftOrigin: boolean } | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const ownerRef = useRef({ travelId: idTravel, collection })
  ownerRef.current = { travelId: idTravel, collection }
  const mountedRef = useRef(true)
  const refreshControllerRef = useRef<AbortController | null>(null)
  const isCurrentGallery = useCallback((target: { travelId: string; collection: string; draftOrigin: boolean }) => {
    const owner = ownerRef.current
    // First upload can create a draft while the parent is committing its id.
    return mountedRef.current && owner.collection === target.collection
      && (owner.travelId === target.travelId || (target.draftOrigin && !owner.travelId))
  }, [])
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false; refreshControllerRef.current?.abort() }
  }, [])
  useEffect(() => {
    if (refreshTarget && !isCurrentGallery(refreshTarget)) {
      refreshControllerRef.current?.abort()
      refreshControllerRef.current = null
      setRefreshTarget(null)
      setIsRefreshing(false)
    }
  }, [collection, idTravel, isCurrentGallery, refreshTarget])

  const offerGalleryRefresh = useCallback((travelId: string) => {
    const target = { travelId, collection, draftOrigin: !idTravel }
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
  const uploadSequenceRef = useRef(0)
  const loadTimeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const cameraInputRef = useRef<HTMLInputElement | null>(null)

  const hasErrors = useMemo(() => images.some((img) => img.error), [images])

  const selectableKeys = useMemo(
    () => images.filter((img) => !img.isUploading).map((img) => img.stableKey ?? img.id),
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
    getBackendId: useCallback((img: GalleryItem) => {
      if (img.isUploading || img.error) return null
      return isBackendImageId(img.id) ? String(img.id) : extractBackendImageIdFromUrl(img.url)
    }, []),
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

    if (Platform.OS === 'web' && normalizedType && !WEB_SUPPORTED_UPLOAD_TYPES.has(normalizedType) && !hasSupportedExtension) {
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
      const prevLoadedByUrl = new Map<string, boolean>()
      // A confirm dialog captures the temp key. The parent then echoes the
      // server id without stableKey; keep the local key so that confirm still
      // finds the tile.
      const prevStableKeyByUrl = new Map<string, string>()
      for (const item of prev) {
        if (!item?.url) continue
        const canonical = canonicalizeUrlForDedupe(item.url)
        if (item.hasLoaded) {
          prevLoadedByUrl.set(canonical, true)
        }
        if (isBackendImageId(item.id)) {
          prevBackendByUrl.set(canonical, item)
        }
        const identity = canonicalizeUrlForDedupe(normalizeDisplayUrl(item.url))
        const localKey = item.stableKey ?? item.id
        if (identity && localKey) prevStableKeyByUrl.set(identity, String(localKey))
      }

      const uploading = prev.filter((img) => img.isUploading)
      const nextFromProps = (initialImagesProp ?? []).map((img) => {
        const url = normalizeDisplayUrl(img.url)
        const identity = canonicalizeUrlForDedupe(url)
        return {
          ...img,
          stableKey: img.stableKey ?? prevStableKeyByUrl.get(identity) ?? String(img.id),
          url,
          isUploading: false,
          uploadProgress: 0,
          error: null,
          hasLoaded: prevLoadedByUrl.get(identity) ?? false,
        }
      })

      const upgradedFromProps = nextFromProps.map((img) => {
        if (isBackendImageId(img.id)) return img
        const known = prevBackendByUrl.get(canonicalizeUrlForDedupe(img.url))
        if (!known) return img
        return {
          ...img,
          id: known.id,
          stableKey: known.stableKey ?? known.id,
        }
      })

      const filteredFromProps = upgradedFromProps.filter((img) => {
        const key = String(img.stableKey ?? img.id)
        if (deletedKeysRef.current.has(key)) return false
        const canonical = canonicalizeUrlForDedupe(img.url)
        if (canonical && deletedUrlsRef.current.has(canonical)) return false
        return true
      })

      const propUrls = new Set(filteredFromProps.map((img) => img.url))
      const preservedUploading = uploading.filter((img) => !propUrls.has(img.url))

      return dedupeGalleryItems([...filteredFromProps, ...preservedUploading])
    })
    setIsInitialLoading(false)
  }, [initialImagesProp])

  useEffect(() => {
    imagesRef.current = images
    for (const key of resolvedUploadsRef.current.keys()) {
      if (!images.some(item => keyOfImage(item) === key && item.isUploading)) {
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
        if (!item || typeof item !== 'object' || !isBackendImageId(String(item.id)) || typeof item.url !== 'string' || !item.url.trim()) {
          const url = typeof item === 'string' ? item : item?.url
          if (url && imagesRef.current.some(image => canonicalizeUrlForDedupe(image.url) === canonicalizeUrlForDedupe(url))) return []
          // A legacy row without a confirmed id must not become a destructive
          // action whose fallback guesses the id from the URL.
          throw new Error('Gallery refresh returned an unidentified image')
        }
        return [{ id: String(item.id), stableKey: String(item.id), url: normalizeDisplayUrl(item.url), caption: item.caption ?? '', isUploading: false }]
      })
      setImages(prev => {
        if (!active()) return prev
        const knownIds = new Set(prev.map(item => String(item.id)))
        const knownUrls = new Set(prev.map(item => canonicalizeUrlForDedupe(item.url)).filter(Boolean))
        return dedupeGalleryItems([...prev, ...rows.filter(row => {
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
  }, [isCurrentGallery, refreshTarget])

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

  const handleUploadImages = useCallback(
    async (files: File[]) => {
      // Читаем актуальную длину из ref, а не из захваченного в замыкании images.length:
      // два быстрых дропа подряд видели бы одинаковое устаревшее значение и могли
      // превысить maxImages.
      if (imagesRef.current.length + files.length > maxImages) {
        void showToast({ type: 'info', text1: i18nT('travel:components.travel.gallery.ImageGallery.maksimum_value1_izobrazheniy_73dec95a', { value1: maxImages }), position: 'bottom' })
        return
      }

      const invalidFiles = files
        .map((file, index) => {
          const error = validateUploadFile(file)
          if (!error) return null
          const tempId = `invalid-${Date.now()}-${index}`
          return {
            id: tempId,
            stableKey: tempId,
            url: '',
            isUploading: false,
            uploadProgress: 0,
            error,
            hasLoaded: false,
          }
        })
        .filter(Boolean) as GalleryItem[]

      if (invalidFiles.length > 0) {
        setImages((prev) => dedupeGalleryItems([...prev, ...invalidFiles]))
      }

      const validFiles = files.filter((file) => !validateUploadFile(file))
      if (validFiles.length === 0) {
        return
      }

      setBatchUploadProgress({ current: 0, total: validFiles.length })

      const batchSequence = ++uploadSequenceRef.current
      const placeholders = validFiles.map((_file, index) => {
        const tempId = `temp-${Date.now()}-${batchSequence}-${index}`
        return {
          id: tempId,
          stableKey: tempId,
          url: '',
          isUploading: true,
          uploadProgress: 0,
          error: null,
        }
      })

      setImages((prev) => dedupeGalleryItems([...prev, ...placeholders]))

      const targetTravelId = await resolveUploadTravelId(idTravel, resolveTravelId)
      if (!targetTravelId) {
        const placeholderKeys = new Set(placeholders.map((item) => item.stableKey))
        const message = i18nT('travel:components.travel.gallery.ImageGallery.oshibka_zagruzki_178f1fc0')
        setImages((prev) => prev.map((img) => (
          placeholderKeys.has(img.stableKey ?? '') ? { ...img, isUploading: false, error: message } : img
        )))
        setBatchUploadProgress(null)
        return
      }

      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i]
        const placeholder = placeholders[i]

        try {
          const stableKey = String(placeholder.stableKey)
          if (deletedKeysRef.current.has(stableKey)) continue
          // Keep the set of already-owned images from the start of this POST,
          // including a preceding upload whose result is not yet committed.
          const knownBefore = [...imagesRef.current, ...resolvedUploadsRef.current.values()]
          const uploadableFile =
            Platform.OS === 'web' ? await prepareWebImageFileForUpload(file) : file

          if (deletedKeysRef.current.has(stableKey)) continue
          const formData = new FormData()
          formData.append('file', uploadableFile)
          formData.append('collection', collection)
          formData.append('id', targetTravelId)

          const response: UploadImageResponse = await uploadImage(formData)
          const uploadedUrlRaw =
            response?.url ||
            response?.data?.url ||
            response?.path ||
            response?.file_url
          const uploadedId = response?.id || response?.data?.id || placeholder.id
          const uploadedCaption = typeof response?.caption === 'string'
            ? response.caption
            : typeof response?.data?.caption === 'string'
              ? response.data.caption
              : ''
          if (uploadedUrlRaw) {
            const finalUrl = normalizeDisplayUrl(String(uploadedUrlRaw))
            const result = {
              id: String(uploadedId),
              url: finalUrl,
              travelId: targetTravelId,
              shared: [...knownBefore, ...imagesRef.current, ...resolvedUploadsRef.current.values()].some(item =>
                (isBackendImageId(String(uploadedId)) && String(item.id) === String(uploadedId))
                || (Boolean(item.url) && canonicalizeUrlForDedupe(item.url) === canonicalizeUrlForDedupe(finalUrl))
              ),
            }
            if (deletedKeysRef.current.has(stableKey)) {
              if (!(await cleanupCancelledUpload(result))) showCancelledCleanupFailed(targetTravelId)
              continue
            }
            resolvedUploadsRef.current.set(stableKey, result)
            setImages((prev) => {
              if (deletedKeysRef.current.has(stableKey)) return prev
              const idx = prev.findIndex((img) => img.stableKey === placeholder.stableKey)
              if (idx >= 0) {
                return dedupeGalleryItems(
                  prev.map((img) =>
                    img.stableKey === placeholder.stableKey
                      ? {
                          ...img,
                          id: String(uploadedId),
                          url: finalUrl,
                          isUploading: false,
                          uploadProgress: 100,
                          error: null,
                          hasLoaded: false,
                          caption: uploadedCaption,
                        }
                      : img,
                  ),
                )
              }

              return dedupeGalleryItems([
                ...prev,
                {
                  ...placeholder,
                  id: String(uploadedId),
                  url: finalUrl,
                  isUploading: false,
                  uploadProgress: 100,
                  error: null,
                  hasLoaded: false,
                  caption: uploadedCaption,
                },
              ])
            })
          } else {
            throw new Error('No URL in response')
          }
        } catch (error) {
          if (deletedKeysRef.current.has(String(placeholder.stableKey))) {
            // No confirmed id means unknown outcome: never delete another row.
            showCancelledCleanupFailed(targetTravelId)
            continue
          }
          const message = getUploadErrorMessage(error)
          setImages((prev) =>
            prev.map((img) =>
              img.stableKey === placeholder.stableKey ? { ...img, isUploading: false, error: message } : img,
            ),
          )
        } finally {
          setBatchUploadProgress({ current: i + 1, total: validFiles.length })
        }
      }

      setBatchUploadProgress(null)
    },
    [cleanupCancelledUpload, collection, idTravel, maxImages, resolveTravelId, showCancelledCleanupFailed, validateUploadFile],
  )

  const handleFilesAccepted = useCallback(
    (files: File[]) => {
      void handleUploadImages(files)
    },
    [handleUploadImages],
  )

  const handleFilesRejected = useCallback((rejections: FileRejection[]) => {
    const rejectedItems = rejections.map((rejection, index) =>
      createRejectedGalleryItem(rejection.file, index, getDropRejectionError(rejection)),
    )
    setImages((prev) => dedupeGalleryItems([...prev, ...rejectedItems]))
  }, [])

  const handleCameraInputChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.currentTarget.files ?? [])
      event.currentTarget.value = ''
      if (files.length > 0) {
        void handleUploadImages(files)
      }
    },
    [handleUploadImages],
  )

  // Плитка убирается сразу, но удаление не «оптимистичное навсегда»: если сервер
  // фото не удалил (кроме 404 — его уже нет), плитка возвращается на своё место,
  // иначе автор считал бы удалённым фото, которое осталось в статье (#3214).
  const deleteByStableKey = useCallback(async (stableKey: string): Promise<boolean> => {
    const snapshot = imagesRef.current
    const index = snapshot.findIndex((img) => (img.stableKey ?? img.id) === stableKey)
    const imageToDelete = index >= 0 ? snapshot[index] : null
    if (!imageToDelete) return true

    const canonicalUrl = imageToDelete.url ? canonicalizeUrlForDedupe(String(imageToDelete.url)) : ''
    deletedKeysRef.current.add(String(stableKey))
    if (canonicalUrl) deletedUrlsRef.current.add(canonicalUrl)
    setImages((prev) => prev.filter((img) => (img.stableKey ?? img.id) !== stableKey))

    const resolved = resolvedUploadsRef.current.get(stableKey)
    if (imageToDelete.isUploading && resolved) {
      resolvedUploadsRef.current.delete(stableKey)
      const cleaned = await cleanupCancelledUpload(resolved)
      if (!cleaned) offerGalleryRefresh(resolved.travelId)
      return cleaned
    }

    const deleteId =
      (isBackendImageId(imageToDelete.id) ? String(imageToDelete.id) : null) ||
      extractBackendImageIdFromUrl(imageToDelete.url)
    if (!deleteId) return true

    try {
      await deleteImage(deleteId)
      return true
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return true
      devError('Gallery delete request failed:', error)
      deletedKeysRef.current.delete(String(stableKey))
      if (canonicalUrl) deletedUrlsRef.current.delete(canonicalUrl)
      setImages((prev) => {
        if (prev.some((img) => (img.stableKey ?? img.id) === stableKey)) return prev
        const next = [...prev]
        next.splice(Math.min(index, next.length), 0, imageToDelete)
        return dedupeGalleryItems(next)
      })
      return false
    }
  }, [cleanupCancelledUpload, offerGalleryRefresh])

  const showDeleteFailed = useCallback(() => {
    void showToast({
      type: 'error',
      text1: i18nT('travel:components.travel.ImageGalleryComponent.errorTitle'),
      text2: i18nT('travel:components.travel.ImageGalleryComponent.deleteFailed'),
      position: 'bottom',
    })
  }, [])

  const handleDeleteImage = useCallback(async (stableKey: string) => {
    const confirmed = await confirmAction({
      title: i18nT('travel:components.travel.gallery.ImageGallery.udalenie_izobrazheniya_f8f83382'),
      message: i18nT('travel:components.travel.gallery.ImageGallery.vy_uvereny_chto_hotite_udalit_eto_izobrazhen_6f7f41ae'),
      confirmText: i18nT('common:action.delete'),
      cancelText: i18nT('common:action.cancel'),
    })
    if (!confirmed) return
    if (!(await deleteByStableKey(stableKey))) showDeleteFailed()
  }, [deleteByStableKey, showDeleteFailed])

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
      .filter((img) => !img.isUploading && !img.error && !img.hasLoaded)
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
              if (item.hasLoaded) return item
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
    const keys = Array.from(selectedKeysRef.current)
    if (keys.length === 0) return
    const confirmed = await confirmAction({
      title: i18nT('travel:components.travel.gallery.ImageGallery.batchDeleteTitle'),
      message: i18nT('travel:components.travel.gallery.ImageGallery.batchDeleteMessage', { value1: keys.length }),
      confirmText: i18nT('common:action.delete'),
      cancelText: i18nT('common:action.cancel'),
    })
    if (!confirmed) return
    let failed = false
    for (const key of keys) {
      if (!(await deleteByStableKey(key))) failed = true
    }
    setSelectedKeys(new Set())
    if (failed) showDeleteFailed()
  }, [deleteByStableKey, showDeleteFailed])

  return (
    <View style={styles.container}>
      {Platform.OS === 'web' ? (
        <>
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
              maxImages={maxImages}
              isMobileWeb={isMobileWeb}
              isUploading={batchUploadProgress !== null}
              batchUploadProgress={batchUploadProgress}
              hasErrors={hasErrors}
              selectableCount={selectableKeys.length}
              selectedCount={selectedKeys.size}
              allSelected={allSelected}
              onFilesAccepted={handleFilesAccepted}
              onFilesRejected={handleFilesRejected}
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

export default React.memo(ImageGallery)
