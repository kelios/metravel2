import type { KeyboardEvent } from 'react'

/** Automatic activation for the map's web tabs and transport radios. */
export function moveMapChoiceFocus(
  event: KeyboardEvent<HTMLElement>,
  role: 'tab' | 'radio',
): void {
  const { key, currentTarget, target } = event
  const selectsRadio = role === 'radio' && (key === ' ' || key === 'Spacebar')
  const step = key === 'ArrowLeft' || (role === 'radio' && key === 'ArrowUp') ? -1
    : key === 'ArrowRight' || (role === 'radio' && key === 'ArrowDown') ? 1 : 0
  if ((!step && !selectsRadio && key !== 'Home' && key !== 'End') || !(target instanceof HTMLElement)) return

  const selector = `[role="${role}"]:not([aria-disabled="true"])`
  const current = target.closest<HTMLElement>(selector)
  if (!current) return
  if (selectsRadio) {
    // RN-Web's Pressable handles Enter for radios but Space only for buttons.
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) current.click()
    return
  }

  const options = Array.from(currentTarget.querySelectorAll<HTMLElement>(selector))
  const index = options.indexOf(current)
  if (index < 0) return

  event.preventDefault()
  event.stopPropagation()
  const nextIndex = key === 'Home' ? 0
    : key === 'End' ? options.length - 1
    : (index + step + options.length) % options.length
  if (nextIndex === index) return
  const next = options[nextIndex]
  next.focus()
  next.click()
}
