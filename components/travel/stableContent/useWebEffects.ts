import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { Dispatch, SetStateAction, useEffect, useInsertionEffect, useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { Platform } from 'react-native'

import { translate as i18nT } from '@/i18n'
import { letterboxGlassFill } from '@/components/ui/ImageCardMedia'
import {
  LETTERBOX_FLOAT_SCALE,
  syncLetterboxFloat,
} from '@/components/ui/ImageCardMediaWebHelpers'
import { sampleDominantColor } from '@/utils/mediaPlaceholderIndex'
import { readViewportSize } from '@/utils/viewportMetrics'
import { isWeservImageUrl, unwrapWeservImageUrl } from '@/utils/weservImageUrl'

import { measureFragmentDeparture, pushFragmentEntry, readFragmentReturn, restoreFragmentDeparture, sameFragmentReturn, type FragmentReturn } from './fragmentReturn'
import { WEB_RICH_TEXT_CLASS, WEB_RICH_TEXT_STYLES_ID } from './webStyles'
// #3262: `data-yt` приходит из разметки статьи — в адрес плеера только id ролика.
import { YOUTUBE_FACADE_VIDEO_ID_RE } from './youtubeFacadeId'

type LightboxImage = { src: string; alt: string }
type LightboxGallery = { images: LightboxImage[]; initialIndex: number }

// #1163: здесь жил механизм `data-weserv-fallback` — таймер на 3.5 с и обработчик
// ошибки, которые подменяли отвалившуюся картинку `images.weserv.nl` на её origin.
// Костыль существовал ровно потому, что сторонний ресайзер стоял в критическом пути
// отрисовки статьи и под холодным кэшем терял часть запросов. Теперь новых weserv-URL
// не создаётся, а легаси-цепочки разворачиваются до origin ещё в `htmlTransform`,
// поэтому подменять в рантайме нечего.
//
// `originFromWeservSrc` оставлен: лайтбокс открывает картинку по её текущему `src`, и
// в кэше браузера/в старом серверном HTML weserv-URL ещё может встретиться.
const originFromWeservSrc = (src: string): string | null => {
  if (!isWeservImageUrl(src)) return null
  const origin = unwrapWeservImageUrl(src)
  return origin && origin !== src ? origin : null
}

const imageLoadedOk = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0

/**
 * Заливка полей рамки под `contain`-фото — тем же механизмом, что и у карточек
 * (`utils/mediaPlaceholderIndex.ts`, #1264). Раньше здесь лежала своя копия
 * усреднения кадра (#1233): у тела статьи манифест цвета не отдаёт (`#1266`), и
 * копия была единственным способом его получить. Теперь ступени «манифест →
 * сэмпл» разбирает общий модуль, вид заливки («жидкое стекло», запасной — «цветное»)
 * задают `utils/letterboxLiquidGlass` и `letterboxGlassFill`, а здесь — только применение к рамке.
 *
 * Ячейки журнальных сеток, в отличие от `adoptNaturalImageAspect`, НЕ пропускаем.
 * Там исключение по делу: геометрию ячейки задаёт обёртка раскладки, и правка аспекта
 * одного кадра разъехалась бы с сеткой. Цвет же — свойство самого кадра: у каждой
 * ячейки свой `<img>`, поэтому и заливка у каждой своя.
 */
const adoptDominantFrameFill = (img: HTMLImageElement, frame: HTMLElement | null) => {
  if (!frame || !imageLoadedOk(img)) return
  if (frame.style.getPropertyValue('--travel-rich-image-fill')) return
  // Сразу — одноцветное стекло по среднему цвету; следом «жидкое стекло» из цветов
  // краёв кадра, тот же рецепт, что у слоя ImageCardMedia. Рецепт приходит только
  // через `import()`: статический импорт склеил бы его с чанком статьи, и карточки
  // главной тянули бы ради него чужой код. Края не читаются (CORS, прозрачный
  // PNG) — остаётся одноцветное. Переменная уходит в `background` рамки (webStyles).
  const color = sampleDominantColor(img)
  if (color) frame.style.setProperty('--travel-rich-image-fill', letterboxGlassFill(color))
  Promise.resolve(import('@/utils/letterboxLiquidGlass'))
    .then(({ liquidGlassFromImage }) => {
      const liquid = liquidGlassFromImage(img)
      if (liquid) frame.style.setProperty('--travel-rich-image-fill', liquid)
    })
    .catch(() => undefined)
}

const FLOAT_SHADOW_CLASS = 'rich-image-float-shadow'

/**
 * «Кадр парит» и в теле статьи — так же, как в слайдере и карточках
 * (`syncLetterboxFloat`): кадр с полями уменьшается и скругляется, под ним — тень.
 * Тень — отдельный `<span>` рядом с `<img>` у того же позиционированного родителя
 * (рамка или ссылка): `clip-path` срезал бы собственную тень картинки. Координаты
 * в пикселях от `offsetLeft/Top` — они не видят `transform`, поэтому не зависят от
 * уменьшения. Полей нет или они меньше 4% — «парения» нет, тень убирается.
 */
const syncBodyImageFloat = (img: HTMLImageElement, frame: HTMLElement | null) => {
  if (!frame || !imageLoadedOk(img)) return
  const parent = img.parentElement
  if (!parent) return
  let shadow = parent.querySelector<HTMLElement>(`:scope > .${FLOAT_SHADOW_CLASS}`)
  const rect =
    getComputedStyle(img).objectFit === 'contain'
      ? syncLetterboxFloat(img, { width: img.naturalWidth, height: img.naturalHeight })
      : null
  if (!rect) {
    shadow?.remove()
    return
  }
  if (!shadow) {
    shadow = document.createElement('span')
    shadow.className = FLOAT_SHADOW_CLASS
    shadow.setAttribute('aria-hidden', 'true')
    parent.insertBefore(shadow, img)
  }
  const width = img.clientWidth * rect.w * LETTERBOX_FLOAT_SCALE
  const height = img.clientHeight * rect.h * LETTERBOX_FLOAT_SCALE
  shadow.style.left = `${Math.round(img.offsetLeft + (img.clientWidth - width) / 2)}px`
  shadow.style.top = `${Math.round(img.offsetTop + (img.clientHeight - height) / 2)}px`
  shadow.style.width = `${Math.round(width)}px`
  shadow.style.height = `${Math.round(height)}px`
}

/**
 * #1188: слот картинки описания резервируется под 16:9 (`normalizeImgTags`), потому что
 * редакторская разметка почти никогда не несёт `width`/`height`. Для кадра других
 * пропорций это оставляет пустые поля: замер прода 2026-07-31 на статье о заброшенных
 * дворцах — портрет 374×499 в слоте 354×195 занимал 146 px из 354, то есть 59% площади
 * пустовало.
 *
 * Как только пиксели пришли, настоящие пропорции известны, и слот принимает их —
 * заполнять больше нечего. Остаток полей закрывает заливка рамки: на web второго
 * растра у слота нет (#1208).
 *
 * Ячейки журнальных сеток не трогаем: их пропорции задаёт сама раскладка
 * (`.img-row-2` / `.img-grid` / `.img-grid-mixed` выставляют `aspect-ratio` на `<p>`),
 * и подмена аспекта одного кадра разъехалась бы с соседями по ряду. Одиночное фото
 * обёртки не имеет — там натуральные пропорции и нужны.
 */
const adoptNaturalImageAspect = (img: HTMLImageElement, frame: HTMLElement | null) => {
  if (!imageLoadedOk(img)) return
  // Размеры, объявленные редактором, — не наше дело: подменять их значит двигать
  // вёрстку там, где автор задал её осознанно. Трогаем только резерв 800×450.
  if (img.getAttribute('data-aspect-fallback') !== '1') return
  if (img.closest('.img-row-2, .img-grid, .img-grid-mixed')) return
  const ratio = `${img.naturalWidth} / ${img.naturalHeight}`
  if (img.style.aspectRatio === ratio) return
  img.style.aspectRatio = ratio
  frame?.style.setProperty('--travel-rich-image-aspect', ratio)
}

type UseStableContentWebEffectsInput = {
  prepared: string
  authoredLanguage?: string
  setLightboxGallery: Dispatch<SetStateAction<LightboxGallery | null>>
  webRichTextStyles: string
  scrollToHashTarget: (hash: string) => boolean
  rootRef: RefObject<HTMLDivElement | null>
}

export function useStableContentWebEffects({
  prepared,
  authoredLanguage,
  setLightboxGallery,
  webRichTextStyles,
  scrollToHashTarget,
  rootRef,
}: UseStableContentWebEffectsInput) {
  const uiLocale = useLocaleRevision()
  const galleryControls = useRef(new Map<HTMLImageElement, HTMLElement>())
  // Как только пиксели пришли, слот принимает настоящие пропорции кадра.
  //
  // #1213: раньше этот же обработчик ставил `--travel-rich-image` — URL фотографии
  // уходил в CSS-фон рамки и браузер качал тот же файл ВТОРОЙ раз (замер прода
  // 2026-08-03: +29 681 B и +174 748 B на фото). Второго растра на web больше нет
  // (#1208), поэтому от загрузки остаётся только геометрия.
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const images = Array.from(rootRef.current?.querySelectorAll<HTMLImageElement>('img') ?? [])
    // «Парение» читает раскладку (clientWidth, offsetLeft), поэтому не зовётся сразу
    // после записи аспекта: один общий ResizeObserver отдаёт размеры уже после
    // layout — и при первом observe, и при ресайзе/повороте, и когда новый аспект
    // рамки после загрузки меняет бокс кадра. Без него «парения» просто нет.
    const frames = new Map<Element, HTMLElement>()
    const observer =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver((entries) => {
            entries.forEach((entry) => {
              const frame = frames.get(entry.target)
              if (frame) syncBodyImageFloat(entry.target as HTMLImageElement, frame)
            })
          })
        : null
    const cleanups = images.map((img) => {
      const frame = img.closest('.rich-image-frame') as HTMLElement | null
      const adoptAspect = (event?: Event) => {
        adoptNaturalImageAspect(img, frame)
        adoptDominantFrameFill(img, frame)
        // Кадр догрузился, а бокс не изменился — ResizeObserver молчит; пересчёт
        // в следующем кадре, когда раскладка уже посчитана.
        if (event && frame) requestAnimationFrame(() => syncBodyImageFloat(img, frame))
      }
      img.addEventListener('load', adoptAspect)
      if (imageLoadedOk(img)) adoptAspect()
      if (frame && observer) {
        frames.set(img, frame)
        observer.observe(img)
      }
      return () => img.removeEventListener('load', adoptAspect)
    })

    return () => {
      cleanups.forEach((cleanup) => cleanup())
      observer?.disconnect()
    }
  }, [prepared, rootRef])

  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return
    const onClick = (e: any) => {
      const target = e.target as HTMLElement | null
      if (!target) return

      const ytRoot = target.closest?.('.yt-lite') as HTMLElement | null
      if (ytRoot && !rootRef.current?.contains(ytRoot)) return
      if (ytRoot) {
        const vid = ytRoot.getAttribute('data-yt')
        if (!vid || !YOUTUBE_FACADE_VIDEO_ID_RE.test(vid)) return
        const iframe = document.createElement('iframe')
        iframe.width = '560'
        iframe.height = '315'
        iframe.src = `https://www.youtube.com/embed/${vid}?autoplay=1&rel=0`
        iframe.title = 'YouTube video'
        iframe.lang = 'en'
        iframe.allow =
          'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
        iframe.setAttribute('allowfullscreen', '')
        Object.assign(iframe.style, {
          position: 'absolute',
          inset: '0',
          width: '100%',
          height: '100%',
          border: '0',
        })
        ytRoot.replaceChildren()
        ytRoot.appendChild(iframe)
        return
      }

      const anchor = target.closest?.(`.${WEB_RICH_TEXT_CLASS} a[href^="#"]`) as HTMLAnchorElement | null
      if (!anchor) return
      if (!rootRef.current?.contains(anchor)) return
      const href = anchor.getAttribute('href') || ''
      if (!href.startsWith('#')) return
      const departure = measureFragmentDeparture(rootRef.current, anchor)
      const didScroll = scrollToHashTarget(href)
      if (didScroll) {
        e.preventDefault?.()
        try {
          pushFragmentEntry(href, departure)
        } catch {
          window.location.hash = href
        }
        cancelReturn()
        arrival = undefined
        left = { href: window.location.href, entry: undefined }
      }
    }

    // #4448: pushState above fires neither event, so this runs only on history
    // traversal. Back lands on the clicked link, Forward on its target. An entry
    // reached from the address it was left for reopens where it was left, as the
    // browser restores a page scroll, even when another entry shares that address.
    type Entry = { href: string; entry: FragmentReturn | undefined }
    let left: Entry = { href: window.location.href, entry: readFragmentReturn() }
    let arrival: { current: Entry; previous: Entry; handled: boolean } | undefined
    let retry: number | undefined
    const cancelReturn = () => {
      if (retry !== undefined) window.clearTimeout(retry)
      retry = undefined
    }
    const readerEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
    const restore = (root: HTMLElement, current: Entry, saved: FragmentReturn) => {
      // WebKit can restore its own inner-scroll position after history events.
      // Recheck the exact clicked link for a short window, never after user input,
      // another entry, a replaced body, or effect cleanup.
      if (!restoreFragmentDeparture(root, saved)) return
      const deadline = Date.now() + 900
      const attempt = () => {
        retry = undefined
        if (Date.now() >= deadline || window.location.href !== current.href
          || !sameFragmentReturn(readFragmentReturn(), saved) || rootRef.current !== root || !root.isConnected) return
        if (!restoreFragmentDeparture(root, saved)) return
        retry = window.setTimeout(attempt, 70)
      }
      retry = window.setTimeout(attempt, 70)
    }
    const followTraversal = (from: string) => {
      const current: Entry = { href: window.location.href, entry: readFragmentReturn() }
      // popstate and hashchange can both report the same entry. Keep the prior
      // mark for direction, even if the first signal cannot identify its source.
      if (!arrival || arrival.current.href !== current.href || !sameFragmentReturn(arrival.current.entry, current.entry)) {
        cancelReturn()
        arrival = { current, previous: left, handled: false }
        left = current
      }
      if (arrival.handled) return
      const root = rootRef.current
      const previous = arrival.previous.entry
      const entry = current.entry
      if (previous && (!entry || entry.at > previous.at)) {
        if (previous.to === current.href) {
          arrival.handled = scrollToHashTarget(window.location.hash)
        }
      } else if (root && entry?.to === from) {
        arrival.handled = true
        // The early shell retains the clicked part across the island swap.
        // Do not race its bounded Back lease; fallback if shell is absent.
        if (!entry.early || !(window as Window & { __metravelEarlyArticleReturn?: boolean }).__metravelEarlyArticleReturn) restore(root, current, entry)
      }
    }
    const onHashChange = (event: HashChangeEvent) => {
      if (!event.newURL || event.newURL === window.location.href) followTraversal(event.oldURL)
    }
    // A changed fragment can be observed through popstate alone; repeated
    // addresses cannot produce hashchange at all. The other signal is deduped.
    const onPopState = () => followTraversal(arrival?.current.href === window.location.href
      && sameFragmentReturn(arrival.current.entry, readFragmentReturn()) ? arrival.previous.href : left.href)

    document.addEventListener('click', onClick)
    window.addEventListener('hashchange', onHashChange)
    window.addEventListener('popstate', onPopState)
    readerEvents.forEach(type => window.addEventListener(type, cancelReturn, { capture: true, passive: true }))
    return () => {
      cancelReturn()
      readerEvents.forEach(type => window.removeEventListener(type, cancelReturn, true))
      document.removeEventListener('click', onClick as any)
      window.removeEventListener('hashchange', onHashChange)
      window.removeEventListener('popstate', onPopState)
    }
  }, [rootRef, scrollToHashTarget])

  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return
    const controlsByImage = galleryControls.current
    const articleImages = () => Array.from(
      rootRef.current?.querySelectorAll<HTMLImageElement>('img') ?? [],
    ).filter(candidate => Boolean(candidate.closest('.rich-image-frame')) && !candidate.closest('a[href]:not([href^="#"])'))
    const controls = articleImages().filter(image => !image.closest('a[href]') && !image.getAttribute('src')?.startsWith('data:'))
      .map(image => {
        if (authoredLanguage) {
          // Give generated UI its own language without overriding the author’s
          // image alt/lang or caption. Touch/mouse still hit the image itself.
          const control = document.createElement('button')
          control.type = 'button'
          control.className = 'rich-image-keyboard-control'
          image.closest('.rich-image-frame')?.appendChild(control)
          controlsByImage.set(image, control)
          return () => control.remove()
        }

        const attributes = ['tabindex', 'role', 'aria-label'].map(name => [name, image.getAttribute(name)] as const)
        image.tabIndex = 0
        image.setAttribute('role', 'button')
        controlsByImage.set(image, image)
        return () => {
          for (const [name, value] of attributes) {
            if (value == null) image.removeAttribute(name)
            else image.setAttribute(name, value)
          }
        }
      })
    const openImage = (image: HTMLImageElement, event: MouseEvent | KeyboardEvent) => {
      const galleryImages = articleImages()
        .map((candidate, index) => {
          const resolvedSrc = candidate.currentSrc || candidate.getAttribute('src') || ''
          // Fullscreen is user-requested; prefer the original to a resize proxy.
          const src = originFromWeservSrc(resolvedSrc) || resolvedSrc
          if (!src || src.startsWith('data:')) return null
          return {
            sourceElement: candidate,
            image: {
              src,
              alt: candidate.getAttribute('alt') || i18nT('travel:components.travel.stableContent.useWebEffects.routeImageAlt', { value1: index + 1 }),
            },
          }
        })
        .filter((entry): entry is { sourceElement: HTMLImageElement; image: LightboxImage } => Boolean(entry))
      const initialIndex = galleryImages.findIndex(entry => entry.sourceElement === image)
      if (initialIndex < 0) return
      event.preventDefault()
      // FullscreenGallery owns focus trapping and restores this trigger on close.
      const trigger = image.closest<HTMLAnchorElement>('a[href]') || controlsByImage.get(image) || image
      trigger.focus({ preventScroll: true })
      setLightboxGallery({ images: galleryImages.map(entry => entry.image), initialIndex })
    }
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      const nativeControlImage = target instanceof HTMLButtonElement
        ? Array.from(controlsByImage).find(([, control]) => control === target)?.[0]
        : undefined
      // Клик по «жидкому стеклу» вокруг парящего кадра попадает в саму рамку:
      // clip-path вынимает поля из зоны попадания <img>, а открывать галерею они должны.
      const frameImage = target.classList?.contains('rich-image-frame')
        ? target.querySelector<HTMLImageElement>(':scope > img[data-letterbox-float], :scope > a > img[data-letterbox-float]')
        : null
      const image =
        nativeControlImage ?? target.closest?.<HTMLImageElement>(`.${WEB_RICH_TEXT_CLASS} img`) ?? frameImage
      if (!image) return
      if (!rootRef.current?.contains(image)) return
      const parentLink = image.closest('a[href]') as HTMLAnchorElement | null
      const href = parentLink?.getAttribute('href') || ''
      if (href && !href.startsWith('#')) {
        return
      }
      openImage(image, e)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      const target = e.target
      if (!(target instanceof HTMLImageElement) || !rootRef.current?.contains(target) || target.getAttribute('role') !== 'button') return
      openImage(target, e)
    }

    document.addEventListener('click', onClick)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('click', onClick)
      document.removeEventListener('keydown', onKeyDown)
      controls.forEach(cleanup => cleanup())
      controlsByImage.clear()
    }
  }, [prepared, authoredLanguage, rootRef, setLightboxGallery])

  // Update only the generated interactive labels; changing the UI locale must
  // not recreate the body, reset a playing embed or move keyboard focus.
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return
    Array.from(galleryControls.current).forEach(([image, control], index) => {
      const fallback = () => i18nT('travel:components.travel.stableContent.useWebEffects.routeImageAlt', { value1: index + 1 })
      control.setAttribute('aria-label', i18nT('shared:components.ui.CustomImageRenderer.otkryt_izobrazhenie_value1_f6c52942', {
        value1: authoredLanguage ? fallback() : image.getAttribute('alt') || fallback(),
      }))
      if (authoredLanguage) control.lang = uiLocale
    })
    rootRef.current?.querySelectorAll<HTMLElement>('.yt-lite > [role="button"]').forEach(control => {
      control.lang = uiLocale
      control.setAttribute('aria-label', i18nT('travel:components.travel.stableContent.htmlTransform.div_class_yt_lite_data_yt_value1_style_posit_873857b2.text01'))
    })
  }, [prepared, authoredLanguage, rootRef, uiLocale])

  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return
    if (typeof window === 'undefined') return
    const hash = window.location.hash
    if (!hash) return

    let cancelled = false
    let attempts = 0
    let timeoutId: number | null = null
    const maxAttempts = 6

    const tick = () => {
      if (cancelled) return
      attempts += 1
      const done = scrollToHashTarget(hash)
      if (done || attempts >= maxAttempts) return
      timeoutId = window.setTimeout(tick, 50)
    }

    tick()

    return () => {
      cancelled = true
      if (timeoutId != null) clearTimeout(timeoutId)
    }
  }, [prepared, scrollToHashTarget])

  useInsertionEffect(() => {
    if (Platform.OS !== 'web') return
    if (typeof document === 'undefined') return
    const existing = document.getElementById(WEB_RICH_TEXT_STYLES_ID) as HTMLStyleElement | null
    if (existing) {
      existing.textContent = webRichTextStyles
      return
    }
    const style = document.createElement('style')
    style.id = WEB_RICH_TEXT_STYLES_ID
    style.textContent = webRichTextStyles
    document.head.appendChild(style)
  }, [webRichTextStyles])

  // Instagram facade → ленивое монтирование настоящего iframe при подходе к вьюпорту.
  // Посты вне экрана (и весь Lighthouse-прогон без скролла) не тянут ~900KB рантайма.
  useEffect(() => {
    if (Platform.OS !== 'web') return
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    const userAgent = String(window.navigator?.userAgent || '')
    const isiOSWebKit =
      /\b(iPhone|iPad|iPod)\b/i.test(userAgent) && /\bAppleWebKit\b/i.test(userAgent)
    // iOS Safari/WKWebView often traps Instagram iframe taps; keep the first-party
    // facade link there so posts open normally and the article text stays responsive.
    if (isiOSWebKit) return

    const isAllowedEmbedSrc = (src: string) => {
      try {
        const url = new URL(src)
        const host = url.hostname.toLowerCase()
        // data-ig-embed приходит из пользовательского HTML — без проверки хоста
        // это обход iframe-allowlist'а sanitizeRichText (произвольный iframe).
        return url.protocol === 'https:' && (host === 'instagram.com' || host === 'www.instagram.com')
      } catch {
        return false
      }
    }

    // Окно (windowing): держим «живыми» не больше CAP эмбедов одновременно. Статья из 39
    // Instagram-постов = 39 кросс-ориджин iframe'ов, если смонтировать все — в медленной
    // сети/регионе страница висит минуту. Поэтому самый дальний от вьюпорта эмбед при
    // выходе за окно сворачиваем обратно в лёгкий facade (он перемонтируется при возврате).
    const CAP = 5
    const mounted: HTMLElement[] = []
    // wrapper → исходный facade-узел (переиспользуем, не пересоздаём из HTML).
    const facadeOf = new Map<HTMLElement, HTMLElement>()

    const distanceFromViewport = (el: HTMLElement, viewportH: number) => {
      const rect = el.getBoundingClientRect()
      const center = rect.top + rect.height / 2
      if (center < 0) return -center
      if (center > viewportH) return center - viewportH
      return 0
    }

    const recycle = (wrapper: HTMLElement) => {
      const idx = mounted.indexOf(wrapper)
      if (idx >= 0) mounted.splice(idx, 1)
      const facade = facadeOf.get(wrapper)
      facadeOf.delete(wrapper)
      if (!facade) {
        wrapper.remove()
        return
      }
      delete facade.dataset.igMounted
      wrapper.replaceWith(facade)
      io?.observe(facade)
    }

    // После каждого монтирования: если живых > CAP — сворачиваем самые дальние от
    // вьюпорта (их перемонтирование при обратном скролле дешевле постоянной нагрузки).
    const enforceCap = () => {
      if (mounted.length <= CAP) return
      // #1643: прямой `window.innerHeight` — forced layout; на travel-детали одно
      // такое чтение стоило 19.4 мс в окне boot (прод-профиль mobile CPU ×4).
      // Общий кэш вьюпорта отдаёт то же число без пересчёта раскладки, цепочка
      // фолбэков сохранена.
      const viewportH =
        readViewportSize()?.height || document.documentElement.clientHeight || 800
      while (mounted.length > CAP) {
        let worst: HTMLElement | null = null
        let worstD = -1
        for (const w of mounted) {
          const d = distanceFromViewport(w, viewportH)
          if (d > worstD) {
            worstD = d
            worst = w
          }
        }
        if (!worst) break
        recycle(worst)
      }
    }

    const mountEmbed = (facade: HTMLElement) => {
      if (facade.dataset.igMounted === '1') return
      const src = facade.getAttribute('data-ig-embed')
      if (!src || !isAllowedEmbedSrc(src)) return
      facade.dataset.igMounted = '1'
      io?.unobserve(facade)

      const wrapper = document.createElement('div')
      wrapper.className = 'instagram-wrapper'

      const iframe = document.createElement('iframe')
      iframe.src = src
      iframe.className = 'instagram-embed instagram-processed'
      iframe.loading = 'lazy'
      iframe.title = 'Instagram post'
      iframe.setAttribute(
        'allow',
        'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture'
      )
      iframe.setAttribute('allowfullscreen', '')

      wrapper.appendChild(iframe)
      // replaceWith, а не вложение в facade: wrapper повторяет габариты facade
      // (430px, рамка, те же margin), поэтому своп не сдвигает layout. Facade-узел
      // сохраняем — при recycle вернём его на место (с тем же data-ig-embed).
      facadeOf.set(wrapper, facade)
      facade.replaceWith(wrapper)
      mounted.push(wrapper)
      enforceCap()
    }

    const collectFacades = () =>
      Array.from(
        rootRef.current?.querySelectorAll<HTMLElement>('.ig-lite:not([data-ig-mounted="1"])') ?? []
      )

    const MARGIN = 600

    let io: IntersectionObserver | null = null
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            // mountEmbed сам делает unobserve, чтобы не держать ссылку на
            // detached-node после replaceWith (в т.ч. на пути прямого scan).
            if (entry.isIntersecting) mountEmbed(entry.target as HTMLElement)
          })
        },
        { rootMargin: `${MARGIN}px 0px` }
      )
    }

    // Facade уже в зоне видимости (±MARGIN) монтируем сразу по rect — это надёжнее,
    // чем ждать первого колбэка IO, который в части движков не стреляет для
    // элементов, попавших во вьюпорт ещё до observe.
    const scan = () => {
      // #1643: см. комментарий в `enforceCap` — общий кэш вместо forced layout.
      const viewportH =
        readViewportSize()?.height || document.documentElement.clientHeight || 0
      collectFacades().forEach((facade) => {
        const rect = facade.getBoundingClientRect()
        if (rect.top < viewportH + MARGIN && rect.bottom > -MARGIN) {
          mountEmbed(facade)
        } else if (io) {
          io.observe(facade)
        } else {
          mountEmbed(facade)
        }
      })
    }

    // scan() с forced layout не гонять на каждую мутацию (наши же mount/recycle их
    // порождают) — коалесцируем в один прогон на кадр.
    let scanScheduled = false
    const scheduleScan = () => {
      if (scanScheduled) return
      scanScheduled = true
      window.requestAnimationFrame(() => {
        scanScheduled = false
        scan()
      })
    }

    // Observer только на rich-text контейнер: подписка на document.body гоняла бы
    // scan() (с forced layout) на каждую мутацию DOM во всём приложении.
    let mutationObserver: MutationObserver | null = null
    const attachObserver = () => {
      if (mutationObserver) return
      const richTextContainer = rootRef.current
      if (!richTextContainer) return
      mutationObserver = new MutationObserver(() => scheduleScan())
      mutationObserver.observe(richTextContainer, { childList: true, subtree: true })
    }

    scan()
    attachObserver()
    const rafId = window.requestAnimationFrame(() => {
      attachObserver()
      scan()
    })
    const initialTimeoutId = setTimeout(() => {
      attachObserver()
      scan()
    }, 1000)

    return () => {
      window.cancelAnimationFrame(rafId)
      io?.disconnect()
      mutationObserver?.disconnect()
      clearTimeout(initialTimeoutId)
      mounted.length = 0
      facadeOf.clear()
    }
  }, [prepared, rootRef])
}
