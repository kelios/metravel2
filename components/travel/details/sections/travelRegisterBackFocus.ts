import { buildExplicitLoginHref, buildRegistrationHref } from '@/utils/authNavigation'
import { TRAVEL_REGISTER_SAVE_CTA } from './travelRegisterSaveCta'

export { TRAVEL_REGISTER_SAVE_CTA }

const BUTTON = TRAVEL_REGISTER_SAVE_CTA
const OWNER = '[data-testid="travel-details-scroll"]'
const INPUTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
const RESTORE_TIMEOUT_MS = 2500

/** Only a CTA-owned, adjacent same-document registration round trip can restore. */
export function rememberTravelRegisterBackFocus(href: string) {
  if (typeof window === 'undefined' || !window.navigation) return
  const win = window
  const navigation = win.navigation
  const doc = win.document
  const source = navigation.currentEntry
  let target = new URL(href, win.location.href)
  const isChoice = target.pathname === '/login' && target.searchParams.get('choose') === '1'
  const auth = {
    redirect: target.searchParams.get('redirect'),
    intent: target.searchParams.get('intent'),
    subject: target.searchParams.get('subject'),
  }
  const chosenFormUrls = isChoice ? new Set([
    new URL(buildExplicitLoginHref(auth), win.location.href).href,
    new URL(buildRegistrationHref(auth), win.location.href).href,
  ]) : new Set<string>()
  const selector = `${OWNER} [data-testid="${BUTTON}"]`
  const button = doc.querySelector<HTMLElement>(selector)
  const owner = button?.closest<HTMLElement>(OWNER)
  if (!source?.url || source.url !== win.location.href || !owner || !button
    || target.origin !== win.location.origin || (!isChoice && target.pathname !== '/registration')) return

  const offset = button.getBoundingClientRect().top - owner.getBoundingClientRect().top
  const controller = new AbortController()
  let registrationKey: string | null = null
  let awaitingBack = false
  let restoring = false
  let timer: number | undefined
  let expiry: number | undefined
  const stop = () => {
    controller.abort()
    if (timer !== undefined) win.clearTimeout(timer)
    if (expiry !== undefined) win.clearTimeout(expiry)
  }
  expiry = win.setTimeout(stop, 1500)

  function onCommit(event: NavigationCurrentEntryChangeEvent) {
    const current = navigation.currentEntry
    if (!current) return stop()
    if (!registrationKey) {
      if (event.navigationType !== 'push' || event.from.key !== source?.key
        || current.url !== target.href || current.index !== source.index + 1) return stop()
      registrationKey = current.key
      if (expiry !== undefined) win.clearTimeout(expiry)
      expiry = undefined
      return
    }
    if (event.navigationType === 'replace' && !awaitingBack && event.from.key === registrationKey
      && source?.index === current.index - 1 && chosenFormUrls.has(current.url ?? '')) {
      registrationKey = current.key
      target = new URL(current.url!)
      chosenFormUrls.clear()
      return
    }
    const sourceUrl = source?.url
    if (!awaitingBack) return
    if (restoring && event.navigationType === 'replace' && event.from.key === source?.key
      && current.key === source?.key && current.url === sourceUrl && win.location.href === sourceUrl) return
    if (event.navigationType !== 'traverse' || current.key !== source?.key || current.url !== sourceUrl
      || win.location.href !== sourceUrl) return stop()

    restoring = true
    const expires = Date.now() + RESTORE_TIMEOUT_MS
    const attempt = () => {
      if (Date.now() >= expires || navigation.currentEntry?.key !== source?.key
        || win.location.href !== sourceUrl) return stop()
      const element = doc.querySelector<HTMLElement>(selector)
      const scroller = element?.closest<HTMLElement>(OWNER)
      if (element?.isConnected && scroller && !element.closest('[inert], [aria-hidden="true"]')) {
        const elementRect = element.getBoundingClientRect()
        const frame = scroller.getBoundingClientRect()
        if (elementRect.height > 0 && frame.height > 0 && scroller.clientHeight > 0) {
          const boundedOffset = Math.max(0, Math.min(scroller.clientHeight - elementRect.height, offset))
          const requested = scroller.scrollTop + elementRect.top - frame.top - boundedOffset
          const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
          const feasibleTop = Math.max(0, Math.min(max, requested))
          scroller.scrollTop = feasibleTop
          const actual = element.getBoundingClientRect()
          if (Math.abs(scroller.scrollTop - feasibleTop) <= 2 && actual.bottom > frame.top
            && actual.top < frame.top + scroller.clientHeight) {
            element.focus({ preventScroll: true })
            if (doc.activeElement === element) return stop()
          }
        }
      }
      timer = win.setTimeout(attempt, 60)
    }
    for (const input of INPUTS) win.addEventListener(input, stop, { capture: true, signal: controller.signal })
    timer = win.setTimeout(attempt, 0)
  }

  navigation.addEventListener('navigate', (event) => {
    const next = event.destination
    const current = navigation.currentEntry
    if (!registrationKey) {
      if (event.navigationType !== 'push' || !next.sameDocument
        || current?.key !== source.key || next.url !== target.href) stop()
      return
    }
    if (!awaitingBack && event.navigationType === 'replace' && next.sameDocument
      && current?.key === registrationKey && chosenFormUrls.has(next.url)) return
    if (event.navigationType === 'replace' && next.sameDocument && next.url === current?.url
      && (!awaitingBack || (restoring && current?.key === source.key && current.url === source.url))) return
    if (!awaitingBack && event.navigationType === 'traverse' && next.sameDocument
      && current?.key === registrationKey && current.url === target.href
      && next.key === source.key && next.url === source.url
      && next.index === current.index - 1) {
      awaitingBack = true
      return
    }
    stop()
  }, { signal: controller.signal })
  navigation.addEventListener('currententrychange', onCommit, { signal: controller.signal })
}
