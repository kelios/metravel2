import { createElement } from 'react'
import { Platform } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'

import AdventReminderButton from '@/components/advent/AdventReminderButton'
import type { AdventDoorView } from '@/hooks/useAdventCampaign'
import { sendAnalyticsEvent } from '@/utils/analytics'

const mockDownload = jest.fn(() => true)
let mockResolveDownload: ((download: typeof mockDownload) => void) | undefined

jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn(), queueAnalyticsEvent: jest.fn() }))
// The separate module sandbox intentionally blocks the lazy loader after import
// resolution: Promise assimilation in loadDownload waits for this real promise.
jest.mock('@/utils/downloadUrlOnWeb', () => ({
  downloadBlobOnWeb: new Promise<typeof mockDownload>((resolve) => { mockResolveDownload = resolve }),
}))

const doors = ['2026-12-01', '2026-12-24'].map((date, index) => ({ day: index + 1, date, bonus: false })) as unknown as AdventDoorView[]

it('#4664 pending lazy download rechecks the final-day cutoff before dispatch', async () => {
  const previous = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  jest.useFakeTimers()
  jest.clearAllMocks()
  const now = new Date(2026, 11, 24, 17, 59, 59)
  jest.setSystemTime(now)
  const screen = await render(createElement(AdventReminderButton, { doors, todayIso: '2026-12-24', now, year: 2026, placement: 'next' }))
  try {
    await act(async () => { await Promise.resolve() })
    expect(mockResolveDownload).toEqual(expect.any(Function))
    await fireEvent.changeText(screen.getByTestId('advent-reminder-next-time'), '18:00')
    await fireEvent.press(screen.getByTestId('advent-reminder-next'))
    expect(mockDownload).not.toHaveBeenCalled()
    await act(async () => {
      jest.advanceTimersByTime(1000)
      if (!mockResolveDownload) throw new Error('Lazy loader did not start')
      mockResolveDownload(mockDownload)
      await Promise.resolve()
    })
    expect(mockDownload).not.toHaveBeenCalled()
    expect(sendAnalyticsEvent).not.toHaveBeenCalled()
    expect(screen.queryByTestId('advent-reminder-next-saved')).toBeNull()
  } finally { await screen.unmount(); jest.useRealTimers(); Object.defineProperty(Platform, 'OS', { configurable: true, value: previous }) }
})
