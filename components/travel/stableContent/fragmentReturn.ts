/**
 * #4448: «Назад» и «Вперёд» после перехода по авторской ссылке `#id` в теле статьи.
 *
 * Статья листается во внутреннем ScrollView, а его позицию браузер при обходе
 * истории не восстанавливает. Точка ухода лежит в `history.state` той записи, с
 * которой читатель ушёл: роутер переписывает состояние только новой записи, а эта
 * переживает и обход истории, и ключи записей, совпадающие без Navigation API.
 */
import { WEB_RICH_TEXT_CLASS } from './webStyles'
import { isActualPublicArticleReadingPath } from '../reading/articleReadingPublicPath'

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


function resolveFragmentTarget(hash: string, owner?: HTMLElement): HTMLElement | null {
  try {
    if (typeof document === 'undefined' || !hash.startsWith('#')) return null
    const id = decodeURIComponent(hash.slice(1))
    if (!id) return null
    const global = document.getElementById(id)
    if (global && (!owner || owner.contains(global))) return global
    const scope = owner ?? document
    // Scoped fallback avoids duplicate ids in a retained/hidden article.
    if (typeof CSS !== 'undefined' && CSS.escape) {
      const escaped = CSS.escape(id)
      return scope.querySelector<HTMLElement>(`[id="${escaped}"],[name="${escaped}"]`)
    }
    return Array.from(scope.querySelectorAll<HTMLElement>('[id],[name]'))
      .find(node => node.id === id || node.getAttribute('name') === id) ?? null
  } catch { return null }
}

export function scrollToArticleFragment(hash: string, owner?: HTMLElement): boolean {
  const target = resolveFragmentTarget(hash, owner)
  if (!target || (owner && !isActiveElement(target))) return false
  try {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return true
  } catch { return false }
}

/** A retained route or hidden body must never become the active scroll owner. */
function isActiveElement(element: HTMLElement): boolean {
  if (!element.isConnected || element.closest('[hidden],[inert],[aria-hidden="true"]')) return false
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const style = node.ownerDocument.defaultView?.getComputedStyle(node)
    if (style?.display === 'none' || style?.visibility === 'hidden') return false
  }
  return true
}

function isActiveArticleOwner(owner: HTMLElement): boolean {
  if (!isActiveElement(owner)) return false
  const owners = Array.from(owner.ownerDocument.querySelectorAll<HTMLElement>(SCROLL_OWNER)).filter(isActiveElement)
  return owners.length === 1 && owners[0] === owner
}

function activeArticleOwner(root: HTMLElement): HTMLElement | null {
  const owner = root.closest<HTMLElement>(SCROLL_OWNER)
  return owner && isActiveElement(root) && isActiveArticleOwner(owner) ? owner : null
}

/** The rich renderer's initial hash is scoped to the current article if it
 * has a scroll owner; standalone rich content keeps its existing behavior. */
export function scrollToInitialArticleFragment(root: HTMLElement | null, hash: string, scroll: (hash: string) => boolean): boolean {
  if (!root) return false
  if (!root.closest(SCROLL_OWNER)) return scroll(hash)
  const owner = activeArticleOwner(root)
  return !!owner && scrollToArticleFragment(hash, owner)
}

type ArticleReturnLease = {
  href: string; saved: FragmentReturn; deadline: number; cancel: () => void
}
const ownerReturns = new WeakMap<HTMLElement, ArticleReturnLease>()
const readerEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
const sameEntry = (lease: ArticleReturnLease) => window.location.href === lease.href
  && sameFragmentReturn(readFragmentReturn(), lease.saved)

/** A valid Back receipt suppresses the deferred renderer's initial hash scroll.
 * On genuine reader input the correction stops, but this entry's hash is still
 * not a new navigation: don't reclaim the reader when the body later swaps. */
export function hasArticleFragmentReturnReceipt(root: HTMLElement | null): boolean {
  const owner = root && activeArticleOwner(root)
  const lease = owner && ownerReturns.get(owner)
  if (!owner || !lease) return false
  if (sameEntry(lease)) return true
  lease.cancel()
  ownerReturns.delete(owner)
  return false
}

function restoreOwnedDeparture(owner: HTMLElement, root: HTMLElement, href: string, saved: FragmentReturn) {
  const previous = ownerReturns.get(owner)
  if (previous && previous.href === href && sameFragmentReturn(previous.saved, saved)) return
  previous?.cancel()
  const deadline = Date.now() + 900
  if (!restoreFragmentDeparture(root, saved)) return
  let timer: number | undefined
  let stopped = false
  const cancel = () => {
    stopped = true
    if (timer !== undefined) window.clearTimeout(timer)
    timer = undefined
    readerEvents.forEach(type => window.removeEventListener(type, cancel, true))
  }
  const lease: ArticleReturnLease = { href, saved, deadline, cancel }
  ownerReturns.set(owner, lease)
  const attempt = () => {
    timer = undefined
    if (stopped || Date.now() >= lease.deadline || ownerReturns.get(owner) !== lease
      || !sameEntry(lease) || !isActiveArticleOwner(owner)) {
      cancel()
      if ((!sameEntry(lease) || !isActiveArticleOwner(owner)) && ownerReturns.get(owner) === lease) ownerReturns.delete(owner)
      return
    }
    // Resolve only the saved part/link within the same live ScrollView. The
    // SSR island may have been replaced between attempts; no new deadline.
    const currentRoot = owner.querySelectorAll<HTMLElement>(PART)[saved.part]
    if (currentRoot && activeArticleOwner(currentRoot) === owner) restoreFragmentDeparture(currentRoot, saved)
    timer = window.setTimeout(attempt, 70)
  }
  readerEvents.forEach(type => window.addEventListener(type, cancel, { capture: true, passive: true }))
  timer = window.setTimeout(attempt, 70)
}

/** The SSR description island is readable before DeferredStableContent loads.
 * Both DOM owners must record authored fragment departures, using one history
 * protocol. The saved mark survives the island replacement. */
export function bindArticleFragmentNavigation(getRoot: () => HTMLElement | null, scrollToHashTarget: (hash: string) => boolean, requireArticleOwner = false) {
  // Offline islands do not participate. A structurally owned but currently
  // hidden or ambiguous article may become visible without remounting.
  let wasOwned = Boolean(getRoot()?.closest(SCROLL_OWNER))
  if (requireArticleOwner && !wasOwned) return () => {}
  type Entry = { href: string; entry: FragmentReturn | undefined }
  type Binding = {
    owner: HTMLElement | null; path: string; left: Entry;
    arrival?: { current: Entry; previous: Entry; handled: boolean }
  }
  let bound: Binding | undefined
  const pathNow = () => window.location.pathname + window.location.search
  const currentEntry = (): Entry => ({ href: window.location.href, entry: readFragmentReturn() })
  const cancelOwner = (owner: HTMLElement) => {
    ownerReturns.get(owner)?.cancel()
    ownerReturns.delete(owner)
  }
  const acquire = (): { root: HTMLElement; binding: Binding; fresh: boolean } | null => {
    const root = getRoot()
    const path = pathNow()
    const structuralOwner = root?.closest<HTMLElement>(SCROLL_OWNER) ?? null
    if (structuralOwner) wasOwned = true
    const owner = root ? activeArticleOwner(root) : null
    if (bound?.owner && (bound.path !== path || bound.owner !== structuralOwner || !isActiveArticleOwner(bound.owner))) {
      const lease = ownerReturns.get(bound.owner)
      // A neighbouring retained binding may only now observe a route commit.
      // It must not cancel a newer lease already valid for the active entry.
      if (!isActiveArticleOwner(bound.owner) || (lease && !sameEntry(lease))) cancelOwner(bound.owner)
    }
    // A formerly owned root must never fall back to global scroll when
    // detached, hidden, or ambiguous among retained route owners.
    if (!root || !isActiveElement(root) || (wasOwned && !owner)
      || (requireArticleOwner && (!owner || !isActualPublicArticleReadingPath(window.location.pathname)))) {
      bound = undefined
      return null
    }
    if (!bound || bound.path !== path || bound.owner !== owner) {
      // Rebase on the currently committed document before accepting a new
      // click. A cross-route history event is not an authored Back/Forward.
      const current = currentEntry()
      bound = { owner, path, left: current, arrival: { current, previous: current, handled: true } }
      return { root, binding: bound, fresh: true }
    }
    return { root, binding: bound, fresh: false }
  }
  // Acquire on mount when active so the first same-document history traversal
  // after a body swap knows the committed entry; otherwise acquire on demand.
  acquire()
  const scrollWithinOwner = (binding: Binding, hash: string) => binding.owner
    ? scrollToArticleFragment(hash, binding.owner)
    : scrollToHashTarget(hash)
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('.yt-lite')) return
    const anchor = target?.closest<HTMLAnchorElement>(`${PART} a[href^="#"]`)
    const active = acquire()
    if (!active || !anchor || !active.root.contains(anchor) || anchor.hasAttribute('download')
      || (anchor.target && anchor.target !== '_self')) return
    const { root, binding } = active
    const href = anchor.getAttribute('href') || ''
    const departure = measureFragmentDeparture(root, anchor)
    if ((requireArticleOwner && !departure) || !scrollWithinOwner(binding, href)) return
    event.preventDefault()
    try {
      pushFragmentEntry(href, departure)
    } catch {
      window.location.hash = href
    }
    if (binding.owner) cancelOwner(binding.owner)
    binding.arrival = undefined
    binding.left = { href: window.location.href, entry: undefined }
  }

  // pushState above fires neither event. Deduplicate popstate/hashchange
  // against the same entry while preserving the previous mark for direction.
  const followTraversal = (active: NonNullable<ReturnType<typeof acquire>>, from: string) => {
    if (active.fresh) return
    const { root, binding } = active
    const current = currentEntry()
    if (!binding.arrival || binding.arrival.current.href !== current.href
      || !sameFragmentReturn(binding.arrival.current.entry, current.entry)) {
      const lease = binding.owner && ownerReturns.get(binding.owner)
      if (binding.owner && lease && !sameEntry(lease)) cancelOwner(binding.owner)
      binding.arrival = { current, previous: binding.left, handled: false }
      binding.left = current
    }
    if (binding.arrival.handled) return
    const previous = binding.arrival.previous.entry
    const entry = current.entry
    if (previous && (!entry || entry.at > previous.at)) {
      // Only the rich-text part that recorded the departure owns Forward.
      if (previous.to === current.href && (!binding.owner
        || Array.from(binding.owner.querySelectorAll(PART)).indexOf(root) === previous.part)) {
        binding.arrival.handled = scrollWithinOwner(binding, window.location.hash)
      }
    } else if (binding.owner && entry?.to === from) {
      binding.arrival.handled = true
      restoreOwnedDeparture(binding.owner, root, current.href, entry)
    }
  }
  const onHashChange = (event: HashChangeEvent) => {
    if (event.newURL && event.newURL !== window.location.href) return
    const active = acquire()
    if (active) followTraversal(active, event.oldURL)
  }
  const onPopState = () => {
    const active = acquire()
    if (!active) return
    const { binding } = active
    const from = binding.arrival?.current.href === window.location.href
      && sameFragmentReturn(binding.arrival.current.entry, readFragmentReturn())
      ? binding.arrival.previous.href : binding.left.href
    followTraversal(active, from)
  }

  document.addEventListener('click', onClick)
  window.addEventListener('hashchange', onHashChange)
  window.addEventListener('popstate', onPopState)
  return () => {
    document.removeEventListener('click', onClick)
    window.removeEventListener('hashchange', onHashChange)
    window.removeEventListener('popstate', onPopState)
    // React swaps the body under the same owner. Only teardown of the actual
    // owner (after the commit) ends its lease rather than the root's cleanup.
    const owner = bound?.owner
    if (owner) void Promise.resolve().then(() => { if (!owner.isConnected) cancelOwner(owner) })
  }
}
