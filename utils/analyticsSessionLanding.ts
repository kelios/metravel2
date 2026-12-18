import { Platform } from 'react-native'

import { readConsent } from '@/utils/consent'

/**
 * Страница-вход визита вкладки (#4223). Модуль грузится только динамическим
 * импортом из `trackArticleAnswerImpression`: статический импорт из общего
 * графа (`analyticsContext`, статья) перекраивал общие чанки и добавлял eager-
 * запрос. Ключ снимает `clearAnalyticsIdentity` тем же литералом.
 */
export const SESSION_LANDING_PATH_KEY = 'metravel_analytics_landing_v1'
/** Вкладка открыта ссылкой с нашего же сайта: визит начался не в ней. */
const CONTINUED_VISIT = '-'

/** Адрес, с которым документ был загружен, а не текущий (как `landingHref` в `analyticsContext`). */
const getDocumentLandingHref = (w: Window): string => {
  try {
    const entry = w.performance?.getEntriesByType?.('navigation')?.[0]
    if (entry?.name) return String(entry.name)
  } catch {
    // ниже
  }
  return String(w.location?.href || '')
}

const trimPath = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path)

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

const resolveLandingPath = (w: Window): string | undefined => {
  if (hostOf(w.document?.referrer || '') === w.location.hostname) return CONTINUED_VISIT
  try {
    return trimPath(new URL(getDocumentLandingHref(w)).pathname)
  } catch {
    return undefined
  }
}

/**
 * Открыл ли текущий путь визит. Вход фиксируется один раз на вкладку, как
 * источник трафика: SPA-переход на другую статью — уже не вход, перезагрузка
 * входа — по-прежнему вход (как `landingPage` в GA4). Без согласия на аналитику
 * — `undefined`: метка не пишется, а событие всё равно не уходит.
 */
export const isAnalyticsSessionLanding = (): boolean | undefined => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined
  if (readConsent()?.analytics !== true) return undefined
  let landingPath: string | undefined
  try {
    landingPath = window.sessionStorage?.getItem(SESSION_LANDING_PATH_KEY) || undefined
  } catch {
    landingPath = undefined
  }
  if (!landingPath) {
    landingPath = resolveLandingPath(window)
    if (!landingPath) return undefined
    try {
      window.sessionStorage?.setItem(SESSION_LANDING_PATH_KEY, landingPath)
    } catch {
      // Заблокированное хранилище: вход считается по текущему документу.
    }
  }
  return trimPath(window.location.pathname) === landingPath
}
