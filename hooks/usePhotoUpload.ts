// hooks/usePhotoUpload.ts
// E5: Upload state + logic extracted from PhotoUploadWithPreview.tsx

import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { uploadPhoto } from '@/api/photoUploadResponse';
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore';
import { getSessionWriteMark } from '@/utils/authTokenStore';
import { isTimeoutError } from '@/api/clientErrors';
import { UploadTransportError } from '@/api/clientUploadTransport';
import { normalizeMediaUrl, buildApiPrefixedUrl } from '@/utils/mediaUrl';
import { prepareWebImageFileForUpload, HeicConversionError } from '@/utils/webImageUpload';
import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format'


const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];

export type PhotoUploadSelection = { isCurrent: () => boolean; ownerCurrent: () => boolean };

export type NativeUploadFile = {
  uri: string;
  name: string;
  type: string;
  size?: number;
};

// Capture the original chooser's identity before asynchronous preparation.
// Transport checks the same closure before sending and accepting an answer.
function captureUploadOwner(): () => boolean {
  const owner = useAuthStore.getState().userId;
  const generation = getAuthSessionGeneration();
  const mark = getSessionWriteMark();
  return () => useAuthStore.getState().userId === owner &&
    getAuthSessionGeneration() === generation && getSessionWriteMark() === mark;
}

const normalizeImageUrl = (url?: string | null) => normalizeMediaUrl(url);

// Фото точки маршрута принадлежит списку точек, а не окну редактора: результат,
// пришедший после закрытия окна, всё равно доставляется владельцу (onUpload) —
// одинаково на web и native (#3213). Обложка и прочие коллекции после закрытия
// результат не получают.
const deliversAfterUnmount = (collection: string) => collection === 'travelImageAddress';

export const chooseFallbackUrl = (
  currentDisplayUrl: string, fallbackImageUrl: string | null,
  lastPreviewUrl: string | null, hasTriedFallback: boolean
) => {
  if (hasTriedFallback) return null;
  if (lastPreviewUrl && lastPreviewUrl !== currentDisplayUrl) return lastPreviewUrl;
  if (fallbackImageUrl && fallbackImageUrl !== currentDisplayUrl) return fallbackImageUrl;
  return null;
};

export interface UsePhotoUploadOptions {
  collection: string;
  idTravel?: string | null;
  oldImage?: string | null;
  onUpload?: (imageUrl: string) => void;
  onError?: (message: string) => void;
  onUploadTimeout?: () => void;
  onPreviewChange?: (previewUrl: string | null) => void;
  onRequestRemove?: () => void;
  disabled?: boolean;
  maxSizeMB?: number;
}

export function usePhotoUpload(opts: UsePhotoUploadOptions) {
  const { collection, idTravel, oldImage, onUpload, onError, onUploadTimeout, onPreviewChange, onRequestRemove, disabled = false, maxSizeMB = 10 } = opts;

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [isManuallySelected, setIsManuallySelected] = useState(false);
  const [fallbackImageUrl, setFallbackImageUrl] = useState<string | null>(null);
  const [hasTriedFallback, setHasTriedFallback] = useState(false);
  const [lastPreviewUrl, setLastPreviewUrl] = useState<string | null>(null);
  const [remoteRetryAttempt, setRemoteRetryAttempt] = useState(0);

  const remoteRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ignoredOldImageRef = useRef<string | null>(null);
  const lastNotifiedPreviewRef = useRef<string | null>(null);
  const pendingUploadRef = useRef<{ file: File | NativeUploadFile; ownerCurrent: () => boolean } | null>(null);
  const blobUrlsRef = useRef<Set<string>>(new Set());
  const prevOldImageRef = useRef<string | null | undefined>(undefined);
  const mountedRef = useRef(true);
  const uploadingRef = useRef(false);
  // Номер текущей загрузки: отмена или новая загрузка делают прежний ответ чужим.
  const uploadSeqRef = useRef(0);
  const webSelectionRef = useRef(0);
  // `loading` держат двое (#3312): передний план — открытый выбор или загрузка
  // нового файла, владелец по uploadSeqRef, — и отложенная догрузка очереди
  // (uploadingRef). Каждый снимает блокировку сохранения, только когда второй
  // свободен; иначе догрузка старого файла открывала сохранение посреди выбора.
  const foregroundBusyRef = useRef(false);
  // Поколение очереди. Файл очереди перестаёт быть выбором автора в трёх случаях:
  // явная отмена, новый файл, удаление фото (#3312, #3314). Тогда он не уходит на
  // сервер, а ответ уже идущей догрузки чужой — одинаково до и после её старта.
  const queueEpochRef = useRef(0);
  // Локальное превью уже отдано родителю (нет id или сервер не вернул адрес).
  // Отмена забирает его обратно; загрузка с id, которая onUpload ещё не звала, молчит.
  const handedPreviewRef = useRef(false);
  const supersedeQueuedUpload = useCallback(() => {
    queueEpochRef.current += 1;
    pendingUploadRef.current = null;
  }, []);

  const hasValidImage = Boolean(previewUrl || imageUri);
  const currentDisplayUrl = previewUrl ?? imageUri ?? '';

  // --- Internal helpers ---

  const reportClientError = useCallback((message: string) => {
    if (!message || !mountedRef.current) return;
    setError(message);
    setUploadMessage(null);
    onError?.(message);
  }, [onError]);

  const reportUploadFailure = useCallback((cause: unknown) => {
    const isPointTimeout = Platform.OS !== 'web' && collection === 'travelImageAddress' && (
      isTimeoutError(cause) || (cause instanceof UploadTransportError && cause.reason !== 'network')
    );
    reportClientError(isPointTimeout
      ? i18nT('errorsStatic:api.client.uploadTimeout')
      : cause instanceof HeicConversionError
        ? i18nT('shared:hooks.usePhotoUpload.ne_udalos_preobrazovat_heic_sohranite_foto_k_e692768e')
        : i18nT('shared:hooks.usePhotoUpload.proizoshla_oshibka_pri_zagruzke_cc3f9675'));
    if (isPointTimeout && mountedRef.current) onUploadTimeout?.();
  }, [collection, onUploadTimeout, reportClientError]);

  const applyFallback = useCallback((candidateFallback: string) => {
    setHasTriedFallback(true);
    setRemoteRetryAttempt(0);
    if (remoteRetryTimerRef.current) { clearTimeout(remoteRetryTimerRef.current); remoteRetryTimerRef.current = null; }

    if (/^(blob:|data:)/i.test(candidateFallback)) {
      setIsManuallySelected(true);
      setLastPreviewUrl(candidateFallback);
      setPreviewUrl(candidateFallback);
      setImageUri(null);
      setFallbackImageUrl(null);
    } else {
      setImageUri(candidateFallback);
      setPreviewUrl(null);
    }
    setError(null);
  }, []);

  const handleRemoveImage = useCallback(() => {
    setImageUri(null); setPreviewUrl(null); setFallbackImageUrl(null);
    setHasTriedFallback(false); setUploadMessage(null); setError(null);
    setIsManuallySelected(false); setRemoteRetryAttempt(0);
    supersedeQueuedUpload();
    if (remoteRetryTimerRef.current) { clearTimeout(remoteRetryTimerRef.current); remoteRetryTimerRef.current = null; }
    onPreviewChange?.(null);
    handedPreviewRef.current = false;
    onUpload?.('');
  }, [onPreviewChange, onUpload, supersedeQueuedUpload]);

  const uploadPendingIfPossible = useCallback(async () => {
    const normalizedId = (idTravel ?? '').toString();
    if (!normalizedId || normalizedId === 'null' || normalizedId === 'undefined') return;
    if (!pendingUploadRef.current || uploadingRef.current) return;

    const pending = pendingUploadRef.current;
    pendingUploadRef.current = null;
    if (!pending.ownerCurrent()) return;
    const { file, ownerCurrent } = pending;
    uploadingRef.current = true;
    const epochAtStart = queueEpochRef.current;
    const isSuperseded = () => epochAtStart !== queueEpochRef.current || !ownerCurrent();
    let dispatched = false;

    try {
      setLoading(true); setError(null); setUploadMessage(null);
      const formData = new FormData();
      if (Platform.OS === 'web' && typeof File !== 'undefined' && file instanceof File) {
        formData.append('file', file);
      } else {
        const rnFile = file as { uri: string; name: string; type: string };
        formData.append('file', { uri: rnFile.uri, name: rnFile.name, type: rnFile.type } as unknown as Blob);
      }
      formData.append('collection', collection);
      formData.append('id', normalizedId);

      const response = await uploadPhoto(formData, undefined, { isCurrent: () => !isSuperseded(), onDispatch: () => { dispatched = true; } });
      const uploadedUrl = response.kind === 'uploaded' ? response.url : null;
      const uploadedUrlRaw = response.kind === 'uploaded' ? response.rawUrl : null;

      if (isSuperseded()) return;
      if (!mountedRef.current) {
        if (deliversAfterUnmount(collection) && uploadedUrl) onUpload?.(uploadedUrl);
        return;
      }
      if (uploadedUrl) {
        setImageUri(uploadedUrl); setPreviewUrl(null);
        setFallbackImageUrl(lastPreviewUrl || uploadedUrlRaw || uploadedUrl);
        setHasTriedFallback(false);
        setUploadMessage(i18nT('shared:hooks.usePhotoUpload.fotografiya_uspeshno_zagruzhena_21b2e8f4'));
        onUpload?.(uploadedUrl);
      } else if (response.kind === 'error' || collection === 'travelImageAddress') {
        reportClientError(i18nT('shared:hooks.usePhotoUpload.oshibka_pri_zagruzke_27a0bd4b'));
      } else {
        setUploadMessage(i18nT('shared:hooks.usePhotoUpload.prevyu_sohraneno_poprobuyte_zagruzit_pozzhe_ad990114'));
      }
    } catch (cause) {
      if (isSuperseded()) return;
      if (!dispatched) pendingUploadRef.current = pending;
      reportUploadFailure(cause);
    } finally {
      uploadingRef.current = false;
      if (mountedRef.current && !foregroundBusyRef.current) setLoading(false);
    }
  }, [collection, idTravel, lastPreviewUrl, onUpload, reportClientError, reportUploadFailure]);

  // Auto-upload pending
  useEffect(() => { void uploadPendingIfPossible(); }, [uploadPendingIfPossible]);

  // Cleanup on unmount
  useEffect(() => {
    mountedRef.current = true;
    const currentBlobUrls = blobUrlsRef.current;
    return () => {
      mountedRef.current = false;
      if (remoteRetryTimerRef.current) { clearTimeout(remoteRetryTimerRef.current); remoteRetryTimerRef.current = null; }
      currentBlobUrls.forEach((url: string) => { try { URL.revokeObjectURL(url); } catch { /* noop */ } });
      currentBlobUrls.clear();
    };
  }, []);

  const scheduleRemoteRetry = useCallback((url: string) => {
    if (!url || /^(blob:|data:)/i.test(url) || !/^https?:\/\//i.test(url)) return false;
    if (remoteRetryAttempt >= 6 || remoteRetryTimerRef.current) return remoteRetryTimerRef.current !== null;
    const delays = [300, 600, 1200, 2000, 2500, 3000];
    const delayMs = delays[Math.min(remoteRetryAttempt, delays.length - 1)];
    remoteRetryTimerRef.current = setTimeout(() => {
      remoteRetryTimerRef.current = null;
      setRemoteRetryAttempt((prev) => {
        const nextAttempt = prev + 1;
        const base = url.replace(/([?&])__retry=\d+(&)?/g, '$1').replace(/[?&]$/, '');
        const glue = base.includes('?') ? '&' : '?';
        setImageUri(`${base}${glue}__retry=${nextAttempt}`);
        return nextAttempt;
      });
      setPreviewUrl(null);
    }, delayMs);
    return true;
  }, [remoteRetryAttempt]);

  const handleRemovePress = useCallback(() => {
    if (disabled) return;
    if (onRequestRemove) { onRequestRemove(); return; }
    handleRemoveImage();
  }, [disabled, handleRemoveImage, onRequestRemove]);

  // Sync with oldImage
  useEffect(() => {
    const isFirstRender = prevOldImageRef.current === undefined;
    prevOldImageRef.current = oldImage;
    if (isManuallySelected) return;
    if (oldImage && ignoredOldImageRef.current && oldImage === ignoredOldImageRef.current && /^(blob:|data:)/i.test(oldImage)) return;
    if (!oldImage || !oldImage.trim()) {
      if (isFirstRender) return;
      setImageUri(null); setPreviewUrl(null); setFallbackImageUrl(null); setHasTriedFallback(false);
      return;
    }
    const normalized = normalizeImageUrl(oldImage);
    if (normalized && normalized.length > 0) {
      setImageUri(normalized); setFallbackImageUrl(oldImage); setHasTriedFallback(false); setPreviewUrl(null); setError(null);
    }
  }, [oldImage, isManuallySelected]);

  // Notify parent of preview changes
  useEffect(() => {
    const nextValue = previewUrl || imageUri || null;
    if (lastNotifiedPreviewRef.current === nextValue) return;
    lastNotifiedPreviewRef.current = nextValue;
    onPreviewChange?.(nextValue);
  }, [previewUrl, imageUri, onPreviewChange]);

  const validateFile = useCallback((file: File | NativeUploadFile): string | null => {
    const maxSize = maxSizeMB * 1024 * 1024;
    if (typeof file.size === 'number' && file.size > maxSize) {
      return i18nT('shared:hooks.usePhotoUpload.fayl_slishkom_bolshoy_maksimalnyy_razmer_val_4f239ac1', { value1: formatInteger(maxSizeMB) });
    }
    if (file.type && !ALLOWED_TYPES.includes(file.type.toLowerCase())) {
      return i18nT('shared:hooks.usePhotoUpload.nepodderzhivaemyy_format_razresheny_jpg_png__f81e3a7b');
    }
    return null;
  }, [maxSizeMB]);

  // Явная отмена (#3213): ответ сервера по этой загрузке больше никому не
  // доставляется, на экране снова прежнее фото, кнопки сохранения свободны.
  const cancelUpload = useCallback(() => {
    uploadSeqRef.current += 1;
    supersedeQueuedUpload();
    foregroundBusyRef.current = false;
    if (!mountedRef.current) return;
    setLoading(false); setUploadProgress(0); setPreviewUrl(null); setUploadMessage(null); setError(null);
    setIsManuallySelected(false);
    setImageUri(oldImage ? normalizeImageUrl(oldImage) : null);
    if (handedPreviewRef.current) {
      handedPreviewRef.current = false;
      onUpload?.(oldImage ? normalizeImageUrl(oldImage) : '');
    }
  }, [oldImage, onUpload, supersedeQueuedUpload]);

  // «Фото в работе» начинается с запуска выбора (пикер, камера), а не с сети:
  // пока система отдаёт файл, `loading` уже держит сохранение и закрытие (#3213).
  // Отмена выбора или cancelUpload делают выбор чужим, и его файл не грузится.
  const beginSelection = useCallback(() => {
    const seq = ++uploadSeqRef.current;
    const ownerCurrent = captureUploadOwner();
    const isCurrent = () => seq === uploadSeqRef.current && ownerCurrent();
    foregroundBusyRef.current = true;
    setError(null); setLoading(true);
    return {
      isCurrent,
      end: () => {
        if (seq !== uploadSeqRef.current) return;
        foregroundBusyRef.current = false;
        if (mountedRef.current && !uploadingRef.current) setLoading(false);
      },
    };
  }, []);

  // Web chooser/extraction starts earlier than the callback containing the file.
  // Capture an inert intent without changing existing picker/foreground loading.
  const captureWebSelection = useCallback((): PhotoUploadSelection => {
    const selection = ++webSelectionRef.current;
    const seq = uploadSeqRef.current;
    const ownerCurrent = captureUploadOwner();
    return {
      ownerCurrent,
      isCurrent: () => mountedRef.current && selection === webSelectionRef.current &&
        seq === uploadSeqRef.current && ownerCurrent(),
    };
  }, []);

  const handleUploadImage = useCallback(async (file: File | NativeUploadFile, selection?: PhotoUploadSelection) => {
    if (!mountedRef.current || (selection && !selection.isCurrent())) return;
    const seq = ++uploadSeqRef.current;
    const ownerCurrent = selection?.ownerCurrent ?? captureUploadOwner();
    const isCurrent = () => seq === uploadSeqRef.current && ownerCurrent();
    foregroundBusyRef.current = true;
    try {
      setLoading(true); setError(null); setUploadMessage(null); setUploadProgress(0); setHasTriedFallback(false);
      const normalizedId = (idTravel ?? '').toString();
      const hasUploadId = Boolean(normalizedId && normalizedId !== 'null' && normalizedId !== 'undefined');
      const uploadableFile =
        Platform.OS === 'web' && typeof File !== 'undefined' && file instanceof File
          ? await prepareWebImageFileForUpload(file)
          : file;
      if (!isCurrent()) return;
      if (!mountedRef.current && !(deliversAfterUnmount(collection) && hasUploadId)) return;

      const validationError = validateFile(uploadableFile);
      if (validationError) {
        if (mountedRef.current) { reportClientError(validationError); setPreviewUrl(null); }
        return;
      }
      // Принятый файл — новый выбор автора: прежний файл очереди и ответ его догрузки
      // больше не должны подменить это превью.
      supersedeQueuedUpload();

      let previewCandidate = '';
      if (mountedRef.current) {
        if (Platform.OS === 'web' && uploadableFile instanceof File) {
          blobUrlsRef.current.forEach((url) => {
            if (url !== previewUrl) { try { URL.revokeObjectURL(url); } catch { /* noop */ } blobUrlsRef.current.delete(url); }
          });
          previewCandidate = URL.createObjectURL(uploadableFile);
          blobUrlsRef.current.add(previewCandidate);
        } else {
          previewCandidate = (uploadableFile as { uri: string }).uri;
        }
        setPreviewUrl(previewCandidate); setIsManuallySelected(true); setLastPreviewUrl(previewCandidate);
      }

      if (!hasUploadId) {
        setUploadMessage(i18nT('shared:hooks.usePhotoUpload.prevyu_gotovo_sohranite_tochku_dlya_zagruzki_0d630d1b'));
        pendingUploadRef.current = { file: uploadableFile, ownerCurrent };
        handedPreviewRef.current = true;
        onUpload?.(previewCandidate);
        return;
      }

      const formData = new FormData();
      if (Platform.OS === 'web' && uploadableFile instanceof File) {
        formData.append('file', uploadableFile);
      } else {
        const rnFile = uploadableFile as { uri: string; name: string; type: string };
        formData.append('file', { uri: rnFile.uri, name: rnFile.name, type: rnFile.type } as unknown as Blob);
      }
      formData.append('collection', collection);
      formData.append('id', normalizedId);

      const response = await uploadPhoto(formData, (percent) => {
        if (!mountedRef.current || !isCurrent()) return;
        setUploadProgress(Math.min(99, Math.round(percent * 100)));
      }, { isCurrent });
      const uploadedUrl = response.kind === 'uploaded' ? response.url : null;
      const uploadedUrlRaw = response.kind === 'uploaded' ? response.rawUrl : null;
      if (!isCurrent()) return;
      if (!mountedRef.current) {
        if (deliversAfterUnmount(collection) && uploadedUrl) onUpload?.(uploadedUrl);
        return;
      }
      setUploadProgress(100);

      if (uploadedUrl) {
        setImageUri(uploadedUrl); setPreviewUrl(null);
        setFallbackImageUrl(previewCandidate || uploadedUrlRaw || uploadedUrl);
        setHasTriedFallback(false);
        setUploadMessage(i18nT('shared:hooks.usePhotoUpload.fotografiya_uspeshno_zagruzhena_21b2e8f4'));
        handedPreviewRef.current = false;
        onUpload?.(uploadedUrl); setError(null);
      } else if (collection === 'travelImageAddress') {
        setImageUri(normalizeImageUrl(oldImage)); setPreviewUrl(null);
        reportClientError(i18nT('shared:hooks.usePhotoUpload.oshibka_pri_zagruzke_27a0bd4b'));
      } else if (response.kind === 'error') {
        reportClientError(i18nT('shared:hooks.usePhotoUpload.oshibka_pri_zagruzke_27a0bd4b'));
      } else if (previewCandidate) {
        setImageUri(previewCandidate); setPreviewUrl(null);
        setUploadMessage(i18nT('shared:hooks.usePhotoUpload.prevyu_sohraneno_poprobuyte_zagruzit_pozzhe_ad990114'));
        handedPreviewRef.current = true;
        onUpload?.(previewCandidate); setFallbackImageUrl(null); setHasTriedFallback(false); setError(null);
      } else {
        reportClientError(i18nT('shared:hooks.usePhotoUpload.oshibka_pri_zagruzke_27a0bd4b')); setPreviewUrl(null);
      }
    } catch (err) {
      if (!isCurrent()) return;
      console.error('Ошибка при загрузке:', err);
      if (mountedRef.current) {
        reportUploadFailure(err);
        setPreviewUrl(null);
      }
    } finally {
      if (seq === uploadSeqRef.current) {
        foregroundBusyRef.current = false;
        if (mountedRef.current) { if (!uploadingRef.current) setLoading(false); setUploadProgress(0); }
      }
    }
  }, [collection, idTravel, oldImage, previewUrl, onUpload, validateFile, reportClientError, reportUploadFailure, supersedeQueuedUpload]);

  // Image error/load handlers for web
  const handleImageLoadCheck = useCallback((imgEl: HTMLImageElement) => {
    const isDecoded = (imgEl?.naturalWidth ?? 0) > 0 && (imgEl?.naturalHeight ?? 0) > 0;
    if (isDecoded) return;
    const candidateFallback = chooseFallbackUrl(currentDisplayUrl, fallbackImageUrl, lastPreviewUrl, hasTriedFallback);
    if (candidateFallback) { applyFallback(candidateFallback); return; }
    if (/^(blob:|data:)/i.test(currentDisplayUrl)) { ignoredOldImageRef.current = currentDisplayUrl; handleRemoveImage(); return; }
    const apiCandidate = buildApiPrefixedUrl(currentDisplayUrl);
    if (apiCandidate) { applyFallback(apiCandidate); return; }
    setImageUri(null); setPreviewUrl(null); reportClientError(i18nT('shared:hooks.usePhotoUpload.izobrazhenie_ne_naydeno_6a0466ad'));
  }, [currentDisplayUrl, fallbackImageUrl, lastPreviewUrl, hasTriedFallback, applyFallback, handleRemoveImage, reportClientError]);

  const handleImageError = useCallback(() => {
    if (scheduleRemoteRetry(currentDisplayUrl)) return;
    const candidateFallback = chooseFallbackUrl(currentDisplayUrl, fallbackImageUrl, lastPreviewUrl, hasTriedFallback);
    if (candidateFallback) { applyFallback(candidateFallback); return; }
    if (/^(blob:|data:)/i.test(currentDisplayUrl)) { ignoredOldImageRef.current = currentDisplayUrl; handleRemoveImage(); return; }
    const apiCandidate = buildApiPrefixedUrl(currentDisplayUrl);
    if (apiCandidate) { applyFallback(apiCandidate); return; }
    setImageUri(null); setPreviewUrl(null); reportClientError(i18nT('shared:hooks.usePhotoUpload.izobrazhenie_ne_naydeno_6a0466ad'));
  }, [currentDisplayUrl, fallbackImageUrl, lastPreviewUrl, hasTriedFallback, applyFallback, handleRemoveImage, scheduleRemoteRetry, reportClientError]);

  return {
    imageUri, previewUrl, loading, uploadProgress, error, uploadMessage,
    hasValidImage, currentDisplayUrl, fallbackImageUrl, lastPreviewUrl, hasTriedFallback,
    handleUploadImage, handleRemovePress, cancelUpload, beginSelection, captureWebSelection,
    handleImageLoadCheck, handleImageError, applyFallback,
    reportClientError,
    blobUrlsRef,
  };
}
