import { memo, useCallback, useEffect, useLayoutEffect, useRef } from 'react';

export type Priority = 'low' | 'normal' | 'high';

export const loadedWebImageBaseCache = new Set<string>();

export const resolveBaseImageKey = (value: string | null | undefined): string | null => {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  if (/^(data:|blob:)/i.test(raw)) return raw;

  try {
    const url = new URL(raw, 'https://metravel.by');
    return `${url.origin}${url.pathname}`;
  } catch {
    return raw.split('?')[0] || raw;
  }
};

const OPTIMIZATION_PARAM_KEYS = ['w', 'h', 'q', 'fit', 'f', 'output'];

// Identity key strips ONLY optimization params (w/h/q/fit/f/output) so it stays
// stable across scroll/resize re-fetches, but PRESERVES meaningful query such as
// signatures or `?v=` versioning. Two images sharing origin+path but differing by
// signature/version must NOT collapse to the same key (otherwise webLoaded/node
// reuse shows a stale image for the new source).
export const resolveImageIdentityKey = (value: string | null | undefined): string | null => {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  if (/^(data:|blob:)/i.test(raw)) return raw;

  try {
    const url = new URL(raw, 'https://metravel.by');
    OPTIMIZATION_PARAM_KEYS.forEach((key) => url.searchParams.delete(key));
    const query = url.searchParams.toString();
    return `${url.origin}${url.pathname}${query ? `?${query}` : ''}`;
  } catch {
    return raw.split('?')[0] || raw;
  }
};

export const hasOptimizationParams = (value: string | null | undefined): boolean => {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return false;

  try {
    const url = new URL(raw, 'https://metravel.by');
    return ['w', 'h', 'q', 'fit', 'f', 'output'].some((key) => url.searchParams.has(key));
  } catch {
    return false;
  }
};

export const isIOSWebKitUserAgent = (userAgent: string, maxTouchPoints = 0): boolean => {
  const normalizedUserAgent = String(userAgent || '');
  return (
    /iPad|iPhone|iPod/i.test(normalizedUserAgent) ||
    (/Macintosh/i.test(normalizedUserAgent) && maxTouchPoints > 1)
  );
};

export const isIOSSafariUserAgent = (userAgent: string, maxTouchPoints = 0): boolean => {
  const normalizedUserAgent = String(userAgent || '');
  const isIOSDevice = isIOSWebKitUserAgent(normalizedUserAgent, maxTouchPoints);
  const isSafari = /Safari/i.test(normalizedUserAgent) &&
    !/(Chrome|CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|Chromium|Firefox)/i.test(normalizedUserAgent);

  return isIOSDevice && isSafari;
};

export const isIOSSafariWeb = (): boolean => {
  if (typeof navigator === 'undefined') return false;

  const userAgent = String(navigator.userAgent || '');
  const maxTouchPoints = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
  return isIOSSafariUserAgent(userAgent, maxTouchPoints);
};

// Any iOS device — including Chrome/Firefox/etc. on iOS, which are all WebKit
// under the hood and share the same pointer-event-shim behaviour where a late
// preventDefault on a synthesized pointermove is ignored. Gestures driven from
// raw touch events must use this, not the Safari-only check above.
export const isIOSWebKit = (): boolean => {
  if (typeof navigator === 'undefined') return false;

  const userAgent = String(navigator.userAgent || '');
  const maxTouchPoints = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
  return isIOSWebKitUserAgent(userAgent, maxTouchPoints);
};

type WebMainImageProps = {
  src: string;
  alt: string;
  width: number;
  height: number;
  fit: 'contain' | 'cover';
  borderRadius: number;
  loading: 'lazy' | 'eager';
  priority: Priority;
  loaded: boolean;
  srcSet?: string;
  sizes?: string;
  /**
   * #1177: вторым аргументом — фактические пропорции выбранного кандидата.
   * Пропорции нужны, чтобы посчитать поля letterbox и нарисовать подложку
   * сегментами, а не одним `div` на всю плитку. Отдельным колбэком делать нельзя:
   * состояние «показан» и «известны пропорции» обязаны попасть в ОДИН React-коммит,
   * иначе между ними успевает встать кадр, где самый крупный элемент — подложка,
   * и LCP-кандидат фиксируется по ней.
   */
  onLoad?: (resolvedSrc: string, naturalSize?: { width: number; height: number }) => void;
  /**
   * #1177: пропорции отдельно от события загрузки.
   *
   * Первый слайд приходит из кэша hero-preload: узел вставляется уже `complete`, и
   * родитель считает его загруженным ещё до маунта, поэтому отчёт через `onLoad`
   * до него не доходит. Проверено в браузере на прод-сборке: соседние слайды уходили
   * в сегменты, а слайд 0 — самый крупный и единственный видимый — оставался с
   * подложкой на всю плитку. Здесь пропорции сообщаются в момент привязки узла.
   */
  onNaturalSize?: (naturalSize: { width: number; height: number }) => void;
  /**
   * #1264: узел с УЖЕ декодированными пикселями. Нужен второй ступени заливки полей
   * — усреднению кадра в канву, когда манифест цвета не дал. Сообщается там же, где
   * `onNaturalSize`, то есть и на настоящем `load`, и на кэш-хите до маунта.
   */
  onDecoded?: (img: HTMLImageElement) => void;
  /** Кадр с полями «парит» над жидким стеклом (`syncLetterboxFloat`). Только `contain`. */
  floatLetterbox?: boolean;
  /**
   * Доля слота под «парящим» кадром или `null`, когда полей нет. Сообщается на
   * каждом раскрытии и ресайзе узла — тень и стекло в ImageCardMedia идут за ней.
   */
  onLetterboxFloat?: (img: HTMLImageElement, rect: LetterboxPictureRect | null) => void;
  onError?: () => void;
  showImmediately?: boolean;
  /**
   * Keep a near-viewport request alive when a virtualized cell reuses this DOM
   * node for another source. The detached owner is created only inside the
   * browser's bounded native-lazy request band, so far-offscreen rows stay
   * deferred.
   */
  retainRequestOnSourceSwap?: boolean;
};

type RetainedWebImageRequest = {
  image: HTMLImageElement;
  timeout: ReturnType<typeof setTimeout>;
};

const retainedWebImageRequests = new Map<string, RetainedWebImageRequest>();
const RETAINED_WEB_IMAGE_TIMEOUT_MS = 60_000;
// Chromium starts native-lazy image transfers up to roughly 1250 px outside
// the viewport. Use the same bounded band for catalog request ownership: a
// narrower gate can miss an already-started transfer and let the next recycled
// source abort it. FlashList still limits how many catalog cells are mounted.
const RECYCLED_IMAGE_RETAIN_MARGIN_PX = 1250;
const LAZY_IMAGE_RECOVERY_MARGIN_PX = 300;
const useWebLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const isCurrentImageSourceComplete = (image: HTMLImageElement, src: string, srcSet?: string): boolean => {
  if (!image.complete || image.naturalWidth <= 0) return false;
  if (!image.currentSrc) return false;
  const candidates = srcSet
    ? srcSet.split(',').map(candidate => candidate.trim().split(/\s+/)[0])
    : [src];
  return candidates.some(candidate => {
    try {
      return new URL(candidate, document.baseURI).href === image.currentSrc;
    } catch {
      return false;
    }
  });
};

/**
 * FlashList replaces a source-owned `<img>` as a slot moves to another photo.
 * Chromium can abort the old request when its element is removed. A detached
 * `Image` sharing the same responsive source keeps
 * the already-started request owned until load/error, after which normal HTTP
 * cache reuse takes over. This is deliberately called only inside Chromium's
 * bounded native-lazy band; calling it for every lazy row would turn the whole
 * catalog into eager loading.
 */
const retainWebImageRequest = ({
  src,
  srcSet,
  sizes,
  priority,
}: {
  src: string;
  srcSet?: string;
  sizes?: string;
  priority: Priority;
}): void => {
  if (typeof Image === 'undefined') return;
  const key = `${src}\n${srcSet ?? ''}\n${sizes ?? ''}`;
  if (retainedWebImageRequests.has(key)) return;

  const image = new Image();
  const release = () => {
    const retained = retainedWebImageRequests.get(key);
    if (!retained || retained.image !== image) return;
    clearTimeout(retained.timeout);
    retainedWebImageRequests.delete(key);
  };
  const timeout = setTimeout(release, RETAINED_WEB_IMAGE_TIMEOUT_MS);
  retainedWebImageRequests.set(key, { image, timeout });
  image.addEventListener('load', release, { once: true });
  image.addEventListener('error', release, { once: true });
  image.decoding = 'async';
  image.loading = 'eager';
  image.fetchPriority = priority === 'high' ? 'high' : 'low';
  if (sizes) image.sizes = sizes;
  if (srcSet) image.srcset = srcSet;
  image.src = src;
};

/**
 * «Жидкое стекло» (решение владельца 16.12.2026): кадр с полями «парит» над
 * стеклом — чуть меньше слота, со скруглёнными углами и тенью.
 *
 * Бокс `<img>` не меняется: кадр уменьшается через `transform`, а углы режет
 * `clip-path` ровно по видимой картинке. Смена размеров бокса дала бы сдвиг вёрстки
 * (CLS) на каждом слайде с полями и на SSR-кадре hero; `transform` и `clip-path`
 * сдвигом не считаются. Пишется прямо в DOM в момент раскрытия — тем же путём, что
 * `opacity`, — чтобы первый видимый кадр уже стоял на месте.
 */
const LETTERBOX_MIN_GAP = 0.04;
export const LETTERBOX_FLOAT_SCALE = 0.9;
export const LETTERBOX_FLOAT_RADIUS_PX = 10;

/** Доли слота, которые картинка занимает при `contain` (до уменьшения). */
export type LetterboxPictureRect = { w: number; h: number };

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** Системное «уменьшить движение»: кадр садится на стекло и стекло проявляется без анимации. */
export const prefersReducedMotionWeb = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const readLetterboxFloat = (img: HTMLImageElement): LetterboxPictureRect | null => {
  const [w, h] = (img.dataset.letterboxFloat ?? '').split(',').map(Number);
  return w > 0 && h > 0 ? { w, h } : null;
};

const clearLetterboxFloat = (img: HTMLImageElement): void => {
  if (!img.dataset.letterboxFloat) return;
  img.style.clipPath = '';
  img.style.transform = '';
  delete img.dataset.letterboxFloat;
};

/**
 * Ставит или снимает «парение» по ТЕКУЩЕМУ боксу. Пропорции слота живут дольше
 * одной загрузки: поворот телефона, ресайз окна, первый слайд до замера ширины.
 * Поэтому геометрия пересчитывается на каждом раскрытии и на каждом ресайзе узла
 * (ResizeObserver в WebMainImage), а не замораживается первой загрузкой: иначе
 * старый `clip-path` отрезал бы часть самого фото. Возвращает долю слота под
 * картинкой или `null`, если полей нет.
 */
export const syncLetterboxFloat = (
  img: HTMLImageElement,
  natural: { width: number; height: number },
): LetterboxPictureRect | null => {
  const boxW = img.clientWidth;
  const boxH = img.clientHeight;
  if (!boxW || !boxH) return readLetterboxFloat(img);
  const ratio = natural.width / natural.height / (boxW / boxH);
  if (Math.abs(ratio - 1) < LETTERBOX_MIN_GAP) {
    clearLetterboxFloat(img);
    return null;
  }
  const w = round3(Math.min(1, ratio));
  const h = round3(Math.min(1, 1 / ratio));
  const insetX = round3(((1 - w) / 2) * 100);
  const insetY = round3(((1 - h) / 2) * 100);
  const radius = round3(LETTERBOX_FLOAT_RADIUS_PX / LETTERBOX_FLOAT_SCALE);
  const style = img.style;
  // Кадр, который уже виден (hero из SSR, `showImmediately`), садится на стекло
  // плавно; ещё скрытый появляется сразу на месте.
  if (!img.dataset.letterboxFloat && style.opacity === '1' && !prefersReducedMotionWeb()) {
    style.transition = 'transform .35s ease';
  }
  style.clipPath = `inset(${insetY}% ${insetX}% round ${radius}px)`;
  style.transform = `scale(${LETTERBOX_FLOAT_SCALE})`;
  img.dataset.letterboxFloat = `${w},${h}`;
  return { w, h };
};

const naturalSizeOf = (img: HTMLImageElement | null): { width: number; height: number } | undefined => {
  if (!img) return undefined;
  const width = Number(img.naturalWidth);
  const height = Number(img.naturalHeight);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return undefined;
  }
  return { width, height };
};

export const WebMainImage = memo(function WebMainImage({
  src,
  alt,
  width,
  height,
  fit,
  borderRadius,
  loading,
  priority,
  loaded,
  srcSet,
  sizes,
  onLoad,
  onNaturalSize,
  onDecoded,
  floatLetterbox = false,
  onLetterboxFloat,
  onError,
  showImmediately = false,
  retainRequestOnSourceSwap = false,
}: WebMainImageProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const loadReportedRef = useRef(false);
  /**
   * `attachImgRef` обязан оставаться стабильным (см. комментарий у него): любая
   * пересборка заставляет React отвязать ref, а в этом окне `handleLoad` теряет
   * доступ к `currentSrc`. Колбэк семпла меняет идентичность, когда заливка уже
   * найдена, поэтому он живёт в ref, а не в зависимостях.
   */
  const onDecodedRef = useRef(onDecoded);
  onDecodedRef.current = onDecoded;
  const onLetterboxFloatRef = useRef(onLetterboxFloat);
  onLetterboxFloatRef.current = onLetterboxFloat;
  const shouldFloat = floatLetterbox && fit === 'contain';
  const sourceKey = `${src}\n${srcSet ?? ''}\n${sizes ?? ''}`;
  const activeSourceKeyRef = useRef(sourceKey);
  const previousLoadedRef = useRef(loaded);
  const handleLoad = useCallback(() => {
    // Neither a cached URL nor a late event proves that this node already owns
    // the active candidate. Reveal only its actual, complete pixels.
    const img = imgRef.current;
    if (!img || !isCurrentImageSourceComplete(img, src, srcSet)) return false;
    // Responsive candidates can change their natural dimensions without a new
    // source set, so report dimensions independently of the once-per-source load.
    const natural = naturalSizeOf(img);
    if (shouldFloat && natural) {
      const rect = syncLetterboxFloat(img, natural);
      onLetterboxFloatRef.current?.(img, rect);
    }
    img.style.opacity = '1';

    if (natural) onNaturalSize?.(natural);
    if (natural && img) onDecodedRef.current?.(img);

    if (loadReportedRef.current) return true;
    loadReportedRef.current = true;
    const resolvedSrc = img?.currentSrc || src;
    onLoad?.(resolvedSrc, natural);
    return true;
  }, [onLoad, onNaturalSize, shouldFloat, src, srcSet]);

  // Слот меняет пропорции без новой загрузки (поворот, ресайз, замер ширины
  // слайдера после первого кадра) — пересчитываем «парение» по новому боксу.
  const identityKey = resolveImageIdentityKey(src) ?? src;
  useEffect(() => {
    const img = imgRef.current;
    if (!shouldFloat || !img || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const natural = img.complete ? naturalSizeOf(img) : undefined;
      if (!natural) return;
      const rect = syncLetterboxFloat(img, natural);
      onLetterboxFloatRef.current?.(img, rect);
    });
    observer.observe(img);
    return () => observer.disconnect();
  }, [shouldFloat, identityKey]);

  const handleLoadRef = useRef(handleLoad);
  handleLoadRef.current = handleLoad;

  // Report cache-hit pixels before paint, including explicit gated consumers.
  // Ordinary source-owned images display their own pixels intrinsically; these
  // checks also recover callbacks missed during responsive source selection.
  useWebLayoutEffect(() => {
    if (activeSourceKeyRef.current !== sourceKey || (previousLoadedRef.current && !loaded)) {
      activeSourceKeyRef.current = sourceKey;
      loadReportedRef.current = false;
    }
    previousLoadedRef.current = loaded;
    let cancelled = false;
    const reportIfCurrent = () => !cancelled && handleLoadRef.current();
    if (!reportIfCurrent()) {
      const img = imgRef.current;
      if (img && !showImmediately) img.style.opacity = '0';
      void Promise.resolve().then(reportIfCurrent);
    }
    return () => { cancelled = true; };
  }, [loaded, showImmediately, sourceKey]);

  // Start the keeper in the same commit that mounts the source-owned node.
  // Waiting for IntersectionObserver alone leaves a race:
  // under CPU ×4 the next 50 ms recycle can arrive before its callback. The
  // geometry check follows Chromium's bounded native-lazy request band. The
  // narrower decode-recovery observer below remains at 300 px.
  useWebLayoutEffect(() => {
    if (!retainRequestOnSourceSwap || typeof window === 'undefined') return;
    const img = imgRef.current;
    if (!img) return;
    const retainIfNearViewport = (): boolean => {
      const rect = img.getBoundingClientRect();
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
      const isNearViewport =
        rect.bottom >= -RECYCLED_IMAGE_RETAIN_MARGIN_PX &&
        rect.top <= viewportHeight + RECYCLED_IMAGE_RETAIN_MARGIN_PX &&
        rect.right >= 0 &&
        rect.left <= viewportWidth;
      // The initial row flips eager/high -> lazy/low after the first scroll.
      // That policy-only update must not create a detached owner for an image
      // whose same candidate is already decoded. A new source-owned node is
      // incomplete until its own candidate arrives, so the keeper stays active.
      if (isNearViewport && !isCurrentImageSourceComplete(img, src, srcSet)) {
        retainWebImageRequest({ src, srcSet, sizes, priority });
      }
      return isNearViewport;
    };
    if (retainIfNearViewport() || typeof IntersectionObserver === 'undefined') return;

    // A freshly remounted FlashList slot can still have its old/far geometry in
    // the layout effect. Observe the same bounded band so its request gains an
    // owner as soon as FlashList places it, without enabling decode recovery.
    const retainObserver = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      if (!isCurrentImageSourceComplete(img, src, srcSet)) {
        retainWebImageRequest({ src, srcSet, sizes, priority });
      }
      retainObserver.disconnect();
    }, {
      rootMargin: `${RECYCLED_IMAGE_RETAIN_MARGIN_PX}px 0px`,
    });
    retainObserver.observe(img);
    return () => retainObserver.disconnect();
  }, [retainRequestOnSourceSwap, src, srcSet, sizes, priority]);

  // #1212: битый `<img>` браузер рисует alt-текстом со значком сломанной
  // картинки — именно это видно в карточке квеста. Гасим узел прямо в
  // обработчике, тем же приёмом, что и раскрытие в `handleLoad`: родитель снимет
  // его следующим коммитом, но ни одного кадра с alt-текстом быть не должно.
  const handleError = useCallback(() => {
    const img = imgRef.current;
    if (img) img.style.opacity = '0';
    onError?.();
  }, [onError]);

  // Стабильная функция: инлайновая пересоздавалась бы каждый рендер, и React на
  // каждом коммите отвязывал бы ref (`null`), а в этом окне `handleLoad` потерял бы
  // доступ к `currentSrc`.
  const attachImgRef = useCallback((node: HTMLImageElement | null) => {
    imgRef.current = node;
    if (node) handleLoadRef.current();
  }, []);

  // Synthesize onLoad for cache hits and for iOS WebKit images whose real load event
  // is lost after a responsive-source swap or scroll restoration. Chrome, Firefox,
  // and Safari on iOS all use WebKit, so relying only on the DOM event can leave the
  // sharp layer at opacity:0 forever while its blurhash remains visible. `decode()`
  // follows the selected srcSet candidate until it is ready; bounded polling covers
  // WebKit builds where decode rejects even though the image later completes.
  useEffect(() => {
    const img = imgRef.current;
    if (handleLoad()) {
      return;
    }

    // Eager list/hero media can miss the event during a very fast cache hit in
    // Chromium too (observed on production after the iOS fix: complete=true,
    // naturalWidth>0, opacity remained 0). Lazy completion polling stays
    // iOS-WebKit-only so desktop article media does not keep background timers.
    //
    // Исключение — активный гейт раскрытия (`showImmediately=false` и слой ещё
    // не загружен): это рециклируемая ячейка, где узел УЖЕ погашен, чтобы не
    // показывать чужой кадр. Там потерянное событие `load` оставило бы карточку
    // пустой навсегда, поэтому страховка нужна и ленивым картинкам — но всё так
    // же по IntersectionObserver, то есть только рядом с вьюпортом.
    const revealGateActive = !showImmediately && !loaded;
    if (!img || (loading !== 'eager' && !isIOSWebKit() && !revealGateActive)) return;

    let cancelled = false;
    let recoveryStarted = false;
    let attempts = 0;
    let intersectionObserver: IntersectionObserver | undefined;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    const reportIfReady = (): boolean => {
      // A source commit precedes passive cleanup. A completion in that gap must
      // check the committed source rather than the previous effect's closure.
      return !cancelled && handleLoadRef.current();
    };

    const startRecovery = () => {
      if (cancelled || recoveryStarted) return;
      recoveryStarted = true;
      intersectionObserver?.disconnect();
      // Responsive selection can finish before the observer callback while a
      // previous decode promise is still pending. Reveal those pixels now.
      if (reportIfReady()) return;

      if (retainRequestOnSourceSwap && !isCurrentImageSourceComplete(img, src, srcSet)) {
        retainWebImageRequest({ src, srcSet, sizes, priority });
      }

      // For lazy article media this runs only once IntersectionObserver reports
      // that the image is close to the viewport, so decode() does not turn all
      // description photos into eager requests.
      if (typeof img.decode === 'function') {
        void img.decode().then(reportIfReady).catch(() => {
          // Keep the bounded completion poll alive; the native onLoad handler is
          // still the primary path and will report immediately if it does fire.
        });
      }

      pollTimer = setInterval(() => {
        attempts += 1;
        if (reportIfReady() || attempts >= 120) {
          if (pollTimer !== undefined) clearInterval(pollTimer);
        }
      }, 250);
    };

    if (loading === 'eager') {
      startRecovery();
    } else if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) startRecovery();
      }, {
        rootMargin: `${LAZY_IMAGE_RECOVERY_MARGIN_PX}px 0px`,
      });
      intersectionObserver.observe(img);
    }

    return () => {
      cancelled = true;
      intersectionObserver?.disconnect();
      if (pollTimer !== undefined) clearInterval(pollTimer);
    };
  }, [
    src,
    srcSet,
    sizes,
    priority,
    loaded,
    loading,
    showImmediately,
    retainRequestOnSourceSwap,
    handleLoad,
  ]);

  return (
    <img
      // One identity owns one native element: a recycled slot cannot carry a
      // different photo's bitmap. Optimization/size updates keep the same node.
      key={resolveImageIdentityKey(src) ?? src}
      ref={attachImgRef}
      // Reused DOM images select responsive candidates on each attribute write.
      // Set the slot and candidate set before src to avoid requesting the old image.
      sizes={sizes}
      srcSet={srcSet}
      src={src}
      alt={alt}
      width={width}
      height={height}
      style={{
        position: 'absolute',
        objectFit: fit === 'cover' ? 'cover' : 'contain',
        objectPosition: 'center',
        inset: 0,
        width: '100%',
        height: '100%',
        maxWidth: 'none',
        maxHeight: 'none',
        zIndex: 1,
        borderRadius,
        display: 'block',
        opacity: showImmediately || loaded ? 1 : 0,
        // Плавное появление имело смысл, только когда под фото лежала размытая
        // подложка и было во что «проявляться». Подложки на web больше нет
        // (#1208), поэтому переход убран — иначе это просто задержка кадра.
        transition: 'none',
        willChange: 'auto',
        contain: 'layout',
      }}
      loading={loading}
      decoding="auto"
      // @ts-ignore -- fetchPriority is a valid img attribute in browsers and not in React DOM typings yet
      fetchPriority={priority === 'high' ? 'high' : priority === 'low' ? 'low' : 'auto'}
      onLoad={handleLoad}
      onError={handleError}
    />
  );
});
