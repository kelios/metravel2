import { translate as i18nT } from '@/i18n'
import { sanitizeAuthSubject } from '@/utils/authNavigation'

/**
 * #2898: заголовок и выгода экрана входа/регистрации по намерению гостя
 * (`docs/features/ux-audit-2026-11-mocks.md` §1). Экран говорит, зачем
 * аккаунт именно сейчас, а не «С возвращением» на всё.
 */
export type AuthIntentGroup = 'new-trip' | 'calendar' | 'favorite' | 'save-point' | 'offline' | 'author' | 'add-place' | 'book' | 'quest' | 'message-author' | 'report'

const INTENT_GROUPS: Record<string, AuthIntentGroup> = {
  calendar: 'calendar',
  'plan-trip': 'calendar',
  favorite: 'favorite',
  'save-point': 'save-point',
  offline: 'offline',
  'share-trip': 'author',
  'create-travel': 'author',
  'add-place': 'add-place',
  'edit-travel': 'author',
  author: 'author',
  'create-book': 'book',
  'build-pdf': 'book',
  quest: 'quest',
  'message-author': 'message-author',
  'quest-point-report': 'report',
  'travel-point-report': 'report',
}

// Ключи — литералами: веб-компиляция переводов не принимает ключи из шаблонных строк.
// `titleWithSubject` есть только там, где название осмысленно (план, избранное, места, офлайн).
const INTENT_KEYS: Record<AuthIntentGroup, { title: string; titleWithSubject?: string; subtitle: string }> = {
  'new-trip': {
    title: 'trips:app.tabs.trips.plan.create.account_required_title',
    subtitle: 'trips:app.tabs.trips.plan.create.account_required_description',
  },
  calendar: {
    title: 'authStatic:authScreen.intent.calendar.title',
    titleWithSubject: 'authStatic:authScreen.intent.calendar.titleWithSubject',
    subtitle: 'authStatic:authScreen.intent.calendar.subtitle',
  },
  favorite: {
    title: 'authStatic:authScreen.intent.favorite.title',
    titleWithSubject: 'authStatic:authScreen.intent.favorite.titleWithSubject',
    subtitle: 'authStatic:authScreen.intent.favorite.subtitle',
  },
  'save-point': {
    title: 'authStatic:authScreen.intent.savePoint.title',
    titleWithSubject: 'authStatic:authScreen.intent.savePoint.titleWithSubject',
    subtitle: 'authStatic:authScreen.intent.savePoint.subtitle',
  },
  offline: {
    title: 'authStatic:authScreen.intent.offline.title',
    titleWithSubject: 'authStatic:authScreen.intent.offline.titleWithSubject',
    subtitle: 'authStatic:authScreen.intent.offline.subtitle',
  },
  author: {
    title: 'authStatic:authScreen.intent.author.title',
    subtitle: 'authStatic:authScreen.intent.author.subtitle',
  },
  'add-place': {
    title: 'authStatic:authScreen.intent.addPlace.title',
    subtitle: 'authStatic:authScreen.intent.addPlace.subtitle',
  },
  book: {
    title: 'authStatic:authScreen.intent.book.title',
    subtitle: 'authStatic:authScreen.intent.book.subtitle',
  },
  'message-author': {
    title: 'authStatic:authScreen.intent.messageAuthor.title',
    subtitle: 'authStatic:authScreen.intent.messageAuthor.subtitle',
  },
  report: {
    title: 'authStatic:authScreen.intent.report.title',
    subtitle: 'authStatic:authScreen.intent.report.subtitle',
  },
  quest: {
    title: 'authStatic:authScreen.intent.quest.title',
    subtitle: 'authStatic:authScreen.intent.quest.subtitle',
  },
}

export const resolveAuthIntentGroup = (intent: unknown): AuthIntentGroup | null => {
  const raw = Array.isArray(intent) ? intent[0] : intent
  if (typeof raw !== 'string') return null
  return INTENT_GROUPS[raw.trim()] ?? null
}

export type AuthIntentCopy = { title: string; subtitle: string; group: AuthIntentGroup }

/**
 * Копия под намерение или `null` — тогда форма показывает свой общий заголовок.
 * Название (`subject`) подставляется только у групп, где оно осмысленно
 * (план, избранное, места, офлайн); без него — общая формулировка той же группы.
 */
export const resolveAuthIntentCopy = (intent: unknown, subject?: unknown, redirect?: string): AuthIntentCopy | null => {
  const rawIntent = Array.isArray(intent) ? intent[0] : intent
  // Only the canonical blank planner entry uses creation copy. Existing route,
  // draft and any other return context retain their established wording.
  const group = rawIntent === 'plan-trip' && redirect === '/trips/plan/create?planner_source=navigation'
    ? 'new-trip'
    : resolveAuthIntentGroup(intent)
  if (!group) return null
  const safeSubject = sanitizeAuthSubject(subject)
  const withSubject = Boolean(safeSubject)
  const keys = INTENT_KEYS[group]
  const isArticleCalendar = group === 'calendar' && typeof rawIntent === 'string'
    && rawIntent.trim() === 'calendar' && typeof redirect === 'string'
    && /^\/(?:[a-z]{2}\/)?travels\/[^/?#]+(?:[?#]|$)/.test(redirect)
  return {
    group,
    title: withSubject && keys.titleWithSubject
      ? i18nT(keys.titleWithSubject, { subject: safeSubject })
      : i18nT(keys.title),
    subtitle: isArticleCalendar
      ? i18nT('authStatic:authScreen.intent.calendar.articleNext')
      : i18nT(keys.subtitle),
  }
}
