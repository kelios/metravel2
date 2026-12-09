/** @jest-environment jsdom */
import {
  buildQuestPointReportRedirect, rememberQuestPointReport, takeQuestPointReport,
} from '@/components/quests/questPointReportNavigation'
import { resolveAuthIntentCopy } from '@/utils/authIntentCopy'

describe('quest report return identity (#3657)', () => {
  const firstQuest = '/pl/quests/15/lida-kids-castle-squire'
  beforeEach(() => {
    window.sessionStorage.clear()
    window.history.replaceState(null, '', firstQuest + '?view=map#route')
  })

  it('keeps the existing native report sign-in and explains the distinct web intent', () => {
    expect(resolveAuthIntentCopy('report')).toBeNull()
    expect(resolveAuthIntentCopy('quest-point-report')?.title).toBe('Войдите, чтобы сообщить об изменении места')
  })

  it('keeps locale and other URL state, consumes the authenticated enquiry once', () => {
    const redirect = buildQuestPointReportRedirect(firstQuest + '?view=map#route', 234)
    expect(redirect).toBe(firstQuest + '?view=map&reportPoint=234#route')
    window.history.replaceState(null, '', redirect)
    expect(takeQuestPointReport(window, false)).toBeUndefined()
    expect(takeQuestPointReport(window, true)).toBe(234)
    expect(window.location.search).toBe('?view=map')
    expect(window.location.hash).toBe('#route')
    expect(takeQuestPointReport(window, true)).toBeUndefined()
  })

  it('recovers the chosen point on Back only on its own quest, then forgets it', () => {
    rememberQuestPointReport(window.location, window.sessionStorage, 234)
    window.history.replaceState(null, '', '/pl/quests/21/some-other-quest')
    expect(takeQuestPointReport(window, false)).toBeUndefined()
    window.history.replaceState(null, '', firstQuest)
    expect(takeQuestPointReport(window, false)).toBe(234)
    expect(takeQuestPointReport(window, false)).toBeUndefined()
  })
})
