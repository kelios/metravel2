import { useEffect, useRef } from 'react'
import { hasPostHeaderSkipTarget } from '@/components/layout/documentView'

interface WebAppRuntimeEffectsProps {
  pathname?: string
}

export default function WebAppRuntimeEffects({ pathname }: WebAppRuntimeEffectsProps) {
  const previousPathname = useRef(pathname)

  useEffect(() => {
    const onUnhandled = (e: PromiseRejectionEvent) => {
      const reason = (e as any)?.reason
      const msg = String(reason?.message ?? reason ?? '')
      const stack = typeof reason?.stack === 'string' ? reason.stack : ''

      const isFontTimeout =
        msg.includes('timeout exceeded') &&
        (String(msg).toLowerCase().includes('fontfaceobserver') ||
          String(stack).toLowerCase().includes('fontfaceobserver') ||
          msg.includes('6000ms timeout exceeded'))

      if (isFontTimeout) {
        e.preventDefault()
      }
    }

    window.addEventListener('unhandledrejection', onUnhandled)
    return () => {
      window.removeEventListener('unhandledrejection', onUnhandled)
    }
  }, [])

  useEffect(() => {
    const routeChanged = previousPathname.current !== pathname
    previousPathname.current = pathname
    const active = document.activeElement as HTMLElement | null
    const postHeaderTarget = hasPostHeaderSkipTarget(pathname)
    // Keep fresh skip links first and let an already-interactive screen recover
    // focus when its clicked control disappears before this chunk mounts.
    if (!routeChanged && active?.id !== 'root' && (postHeaderTarget || navigator.userActivation?.hasBeenActive)) return
    if (!routeChanged && active && active !== document.body && active !== document.documentElement && active.id !== 'root') return
    const scopedMarker = postHeaderTarget ? document.getElementById('route-main-content') : null
    const main = scopedMarker ?? document.getElementById('main-content')
    // An explicit skip may already have reached the new route before this
    // effect. Avoid an artificial blur that would cancel its next Tab.
    if (scopedMarker && active === scopedMarker) return
    if (active && typeof active.blur === 'function') {
      active.blur()
    }
    if (!main) return

    const hadTabIndex = main.hasAttribute('tabindex')
    if (!hadTabIndex) {
      main.setAttribute('tabindex', '-1')
    }
    // Route focus must not undo browser/article Back scroll restoration.
    // The explicit SkipLinks action still scrolls to its target separately.
    if (scopedMarker && routeChanged) main.focus({ preventScroll: true })
    else main.focus()
    if (!hadTabIndex) {
      main.removeAttribute('tabindex')
    }
  }, [pathname])

  return null
}
