/**
 * #4448: «Назад» и «Вперёд» после перехода по авторской ссылке `#id` в теле статьи.
 *
 * Статья листается во внутреннем ScrollView, а его позицию браузер при обходе
 * истории не восстанавливает. Точка ухода лежит в `history.state` той записи, с
 * которой читатель ушёл: роутер переписывает состояние только новой записи, а эта
 * переживает и обход истории, и ключи записей, совпадающие без Navigation API.
 */
import { WEB_RICH_TEXT_CLASS } from './webStyles'

const SCROLL_OWNER = '[data-testid="travel-details-scroll"]'
const PART = `.${WEB_RICH_TEXT_CLASS}`
const STATE_KEY = 'articleReturn'
let lastDepartureAt = 0

export type FragmentReturn = {
  /** Адрес, на который ушли: возврат срабатывает только из него. */
  to: string
  /** Какой по счёту блок текста на странице: описание, советы, плюсы и минусы слушают историю порознь. */
  part: number
  /** Порядковый номер нажатой ссылки среди `#`-ссылок блока: одинаковых бывает несколько. */
  link: number
  /** Высота ссылки над верхом области чтения в момент клика. */
  top: number
  /** Время ухода: дальше по истории оно всегда больше — так «Вперёд» отличается от «Назад». */
  at: number
  /** Native SSR departure: shell owns the same Back lease after replacement. */
  early?: true
}

const fragmentLinks = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'))

const partOf = (owner: HTMLElement, link: HTMLAnchorElement) =>
  Array.from(owner.querySelectorAll(PART)).indexOf(link.closest(PART) as Element)

export function readFragmentReturn(): FragmentReturn | undefined {
  const saved = window.history.state?.[STATE_KEY]
  return saved && typeof saved.to === 'string' && Number.isInteger(saved.part) && Number.isInteger(saved.link)
    && Number.isFinite(saved.top) && Number.isFinite(saved.at)
    ? saved
    : undefined
}

/** Entry equality survives History structured cloning and a duplicate browser event. */
export function sameFragmentReturn(a?: FragmentReturn, b?: FragmentReturn): boolean {
  return a === b || Boolean(a && b && a.at === b.at && a.to === b.to && a.part === b.part
    && a.link === b.link && a.top === b.top)
}

/** Снимает положение нажатой ссылки до того, как страница уедет к цели. */
export function measureFragmentDeparture(root: HTMLElement | null, anchor: HTMLAnchorElement): FragmentReturn | undefined {
  const owner = anchor.closest<HTMLElement>(SCROLL_OWNER)
  const link = root ? fragmentLinks(root).indexOf(anchor) : -1
  if (!owner || link < 0) return undefined
  const top = anchor.getBoundingClientRect().top - owner.getBoundingClientRect().top
  lastDepartureAt = Math.max(lastDepartureAt + 1, Date.now())
  return { to: anchor.href, part: partOf(owner, anchor), link, top, at: lastDepartureAt }
}

/** Помечает текущую запись точкой ухода и создаёт запись цели без этой пометки. */
export function pushFragmentEntry(href: string, departure?: FragmentReturn) {
  const { [STATE_KEY]: _stale, ...state } = (window.history.state ?? {}) as Record<string, unknown>
  if (departure) window.history.replaceState({ ...state, [STATE_KEY]: departure }, '')
  window.history.pushState(state, '', href)
}

/** Возвращает нажатую ссылку на ту высоту, где она была при клике. */
export function restoreFragmentDeparture(root: HTMLElement, saved: FragmentReturn): boolean {
  const link = fragmentLinks(root)[saved.link]
  const owner = link?.closest<HTMLElement>(SCROLL_OWNER)
  if (!root.isConnected || !owner || link.href !== saved.to || partOf(owner, link) !== saved.part) return false
  const delta = link.getBoundingClientRect().top - owner.getBoundingClientRect().top - saved.top
  if (!Number.isFinite(delta)) return false
  if (Math.abs(delta) > 1) owner.scrollTop += delta
  return true
}
