/**
 * Внутренний трафик: наши приёмки и сессии сотрудников (#3506).
 *
 * GA4 исключает такие события фильтром данных «Внутренний трафик», который
 * смотрит только на штатный параметр события `traffic_type`. Метрика получает
 * то же значение параметром визита. У внешнего трафика параметра нет вовсе —
 * пустое значение, а не `external`, чтобы отчёты без фильтра не менялись.
 *
 * Признаки два, оба держатся всю сессию вкладки:
 * - `utm_campaign=test` на входной странице — так размечены наши ручные и
 *   Playwright-приёмки на проде, которые снимают `navigator.webdriver`, чтобы
 *   счётчики вообще стартовали (#2680, 27.10.2026: 14 сессий из Кракова);
 * - сессия staff: суперпользователь или служебный вход «Редакция metravel».
 *
 * Автоматизация с `navigator.webdriver` сюда не относится: её счётчики не
 * стартуют вовсе (`utils/isWebAutomation.ts`, #2192).
 *
 * Модуль без зависимостей: константы сериализуются в инлайн-скрипт
 * (`utils/analyticsInlineScript.ts`), который исполняется до бандла, а состояние
 * сессии ведёт `getAnalyticsTrafficType` в `utils/analyticsContext.ts`.
 */

export const INTERNAL_TRAFFIC_PARAM = 'traffic_type'
export const INTERNAL_TRAFFIC_TYPE = 'internal'

/** Пометка сессии; пишется только при согласии на аналитику. */
export const INTERNAL_TRAFFIC_SESSION_KEY = 'metravel_traffic_internal_v1'

/** Флаги окна: сессия внутренняя; пометка уже передана провайдеру. */
export const INTERNAL_TRAFFIC_WINDOW_FLAG = '__metravelInternalTraffic'
export const INTERNAL_TRAFFIC_GA_APPLIED_FLAG = '__metravelGaInternalTrafficApplied'
export const INTERNAL_TRAFFIC_METRIKA_APPLIED_FLAG = '__metravelMetrikaInternalTrafficApplied'

/** Значения `utm_campaign` наших приёмок; сравнение без регистра и пробелов. */
export const INTERNAL_TEST_UTM_CAMPAIGNS: readonly string[] = ['test']

/**
 * Служебные входы, которые не staff на бэкенде, но и не читатели. Совпадает с
 * `EXCLUDED_USER_IDS` серверной воронки `scripts/quest-funnel.js` — равенство
 * держит тест.
 */
export const SERVICE_ACCOUNT_USER_IDS: readonly number[] = [120]

/**
 * Ключи профиля, которые `stores/authStore.ts` пишет при входе и стирает при
 * выходе. На web AsyncStorage хранит их в localStorage под этими же именами —
 * так инлайн-скрипт узнаёт staff до загрузки бандла.
 */
export const AUTH_SUPERUSER_STORAGE_KEY = 'isSuperuser'
export const AUTH_USER_ID_STORAGE_KEY = 'userId'

export const isInternalTestCampaign = (campaign: unknown): boolean =>
  INTERNAL_TEST_UTM_CAMPAIGNS.includes(String(campaign ?? '').trim().toLowerCase())

export const isInternalTestCampaignHref = (href: unknown): boolean => {
  try {
    return isInternalTestCampaign(new URL(String(href ?? '')).searchParams.get('utm_campaign'))
  } catch {
    return false
  }
}

export const isServiceAccountUserId = (userId: unknown): boolean => {
  const raw = String(userId ?? '').trim()
  return raw !== '' && SERVICE_ACCOUNT_USER_IDS.some((id) => String(id) === raw)
}

/** Staff по состоянию авторизации: суперпользователь или служебный вход. */
export const isInternalStaffIdentity = ({
  isAuthenticated,
  isSuperuser,
  userId,
}: {
  isAuthenticated?: boolean
  isSuperuser?: boolean
  userId?: unknown
}): boolean => Boolean(isAuthenticated) && (isSuperuser === true || isServiceAccountUserId(userId))
