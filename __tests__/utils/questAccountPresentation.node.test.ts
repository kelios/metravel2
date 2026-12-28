/**
 * @jest-environment node
 */
import { hasQuestAccountPresentation, recordQuestAccountPresentation } from '@/utils/questAccountPresentation'

it('does not access browser storage during SSR', () => {
  // The shared Jest setup provides a window even in node environment.
  const scope = globalThis as { window?: unknown }
  const savedWindow = Object.getOwnPropertyDescriptor(scope, 'window')
  delete scope.window
  try {
    expect(typeof window).toBe('undefined')
    expect(hasQuestAccountPresentation('/quests/4/minsk-cmok')).toBe(false)
    expect(() => recordQuestAccountPresentation('/quests/4/minsk-cmok')).not.toThrow()
    expect(() => recordQuestAccountPresentation(null)).not.toThrow()
  } finally {
    if (savedWindow) Object.defineProperty(scope, 'window', savedWindow)
  }
})
