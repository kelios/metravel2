import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'

import { postConsentRecord } from '@/api/consent'
import type { TranslationKey } from '@/i18n/resources'

// Хранилище фактов принятия «действенных» согласий (квест/поездка/контакты).
// Отдельно от cookie-consent (utils/consent.ts), т.к. применимо и на native.
// Формат: { [type]: { version, date } }. Версионирование позволяет повторно
// запросить согласие при обновлении формулировок (юр-проверка owner).
export const ACTION_CONSENT_KEY = 'metravel_action_consents_v1'

// Типы согласий. Часть точек гейта (trip/contact) появится после реализации
// social-trips (Sprint E/F) — константы заведены заранее для переиспользования.
export const CONSENT_TYPES = {
  QUEST_START: 'quest_start',
  TRIP_APPLY: 'trip_apply',
  TRIP_ORGANIZER: 'trip_organizer',
  CONTACT_EXCHANGE: 'contact_exchange',
  EMAIL_SUBSCRIBE: 'email_subscribe',
  TERMS: 'terms',
  COMMUNITY_RULES: 'community_rules',
} as const

export type ConsentType = (typeof CONSENT_TYPES)[keyof typeof CONSENT_TYPES]

interface ActionConsentDescriptor {
  readonly type: ConsentType
  readonly version: string
  readonly labelKey: TranslationKey
}

/**
 * Один version-id представляет точный набор формулировок
 * `subscription.consentLabel` во всех production-локалях RU/BE/UK/PL/EN.
 * При изменении любой из этих формулировок обязательно создаётся новая версия.
 */
export const EMAIL_SUBSCRIPTION_CONSENT = Object.freeze({
  type: CONSENT_TYPES.EMAIL_SUBSCRIBE,
  version: 'email-subscribe-2026-08-20-v1',
  labelKey: 'sharedStatic:subscription.consentLabel',
} as const satisfies ActionConsentDescriptor)

/**
 * #2132: «Пользовательское соглашение» и «Правила сообщества», с которыми человек
 * соглашается до входа и регистрации. Версия — та же, что `CURRENT_TERMS_VERSION`
 * бэкенда (#2128, `GET /api/terms/version/`), и описывает тексты
 * `legal:app.tabs.terms.*` и `legal:app.tabs.community_rules.*` во всех
 * production-локалях. Существенная правка этих текстов = новая версия здесь и на
 * бэкенде: иначе `/user/me/` не попросит повторного согласия.
 */
export const AUTH_TERMS_CONSENT = Object.freeze({
  type: CONSENT_TYPES.TERMS,
  version: '1',
  labelKey: 'authStatic:terms.a11y',
} as const satisfies ActionConsentDescriptor)

export interface ActionConsentRecord {
  version: string
  date: string
}

export type ActionConsentStore = Record<string, ActionConsentRecord>

function parseStore(raw: string | null): ActionConsentStore {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const out: ActionConsentStore = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value && typeof value === 'object') {
        const v = value as { version?: unknown; date?: unknown }
        out[key] = {
          version: typeof v.version === 'string' ? v.version : '1',
          date: typeof v.date === 'string' ? v.date : '',
        }
      }
    }
    return out
  } catch {
    return {}
  }
}

function readWebSync(): ActionConsentStore {
  if (typeof window === 'undefined') return {}
  try {
    return parseStore(window.localStorage.getItem(ACTION_CONSENT_KEY))
  } catch {
    return {}
  }
}

/** Синхронное чтение — корректно только на web (localStorage). На native вернёт {}. */
export function readActionConsentsSync(): ActionConsentStore {
  return Platform.OS === 'web' ? readWebSync() : {}
}

export async function readActionConsentsAsync(): Promise<ActionConsentStore> {
  if (Platform.OS === 'web') return readWebSync()
  try {
    return parseStore(await AsyncStorage.getItem(ACTION_CONSENT_KEY))
  } catch {
    return {}
  }
}

export function hasActionConsent(
  store: ActionConsentStore,
  type: ConsentType,
  version = '1',
): boolean {
  const record = store[type]
  return Boolean(record) && record.version === version
}

/**
 * Зафиксировать согласие локально, затем non-blocking отправить факт на бэкенд
 * (BE-consent-tracking #435, POST /user/consents/). Локальное хранилище —
 * источник правды для UX; серверная запись нужна для аудита/кросс-девайс и
 * никогда не ломает сценарий (см. api/consent.ts — все ошибки проглатываются).
 */
export async function recordActionConsent(
  type: ConsentType,
  version = '1',
  isCurrent?: () => boolean,
): Promise<void> {
  if (isCurrent && !isCurrent()) return
  const store = await readActionConsentsAsync()
  if (isCurrent && !isCurrent()) return
  store[type] = { version, date: new Date().toISOString() }
  const serialized = JSON.stringify(store)
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') window.localStorage.setItem(ACTION_CONSENT_KEY, serialized)
    } else {
      await AsyncStorage.setItem(ACTION_CONSENT_KEY, serialized)
    }
  } catch {
    // ignore — отсутствие хранилища не должно ломать сценарий
  }
  // fire-and-forget: серверный трекинг не блокирует и не валит локальный флоу.
  if (isCurrent) {
    if (isCurrent()) void postConsentRecord(type, version, isCurrent)
  } else {
    void postConsentRecord(type, version)
  }
}
