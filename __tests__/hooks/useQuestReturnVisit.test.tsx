/**
 * #1484: возврат в квесты после ранее завершённого квеста докладывается один
 * раз на прохождение — сервер про заходы в каталог ничего не знает.
 */
import React from 'react'
import { Text } from 'react-native'
import { act, render, waitFor } from '@testing-library/react-native'

const mockSendAnalyticsEvent = jest.fn()
jest.mock('@/utils/analytics', () => ({
  sendAnalyticsEvent: (...args: any[]) => mockSendAnalyticsEvent(...args),
  queueAnalyticsEvent: jest.fn(),
}))
jest.mock('@/services/questReturnReminder', () => ({
  cancelQuestReturnReminder: jest.fn(async () => undefined),
}))

import AsyncStorage from '@react-native-async-storage/async-storage'

import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore'
import { beginAuthPublication } from '@/utils/authTransition'

import { useQuestReturnVisit } from '@/hooks/useQuestReturnVisit'
import { questFinishRecordKey, RETURN_VISIT_WINDOW_MS } from '@/utils/questReturnVisit'

const DAY = 24 * 60 * 60 * 1000
const NOW = 1_800_000_000_000

function Probe() {
  useQuestReturnVisit()
  return <Text>ok</Text>
}

const writeRecord = (record: Record<string, unknown>) =>
  AsyncStorage.setItem(questFinishRecordKey('guest'), JSON.stringify({ ownerId: 'guest', ...record }))

describe('useQuestReturnVisit', () => {
  beforeEach(async () => {
    resetAuthStoreForTests()
    mockSendAnalyticsEvent.mockReset()
    await AsyncStorage.clear()
    jest.mocked(AsyncStorage.getItem).mockClear()
    jest.mocked(AsyncStorage.removeItem).mockClear()
    // These are already booted, known guest visits, not unresolved boot.
    useAuthStore.setState({ authReady: true })
    expect(useAuthStore.getState()).toMatchObject({ authReady: true, isAuthenticated: false, userId: null })
    jest.spyOn(Date, 'now').mockReturnValue(NOW)
  })

  afterEach(() => {
    resetAuthStoreForTests()
    jest.restoreAllMocks()
  })

  it('does not read or report a masked guest until boot and publication settle', async () => {
    useAuthStore.setState({ authReady: false })
    await writeRecord({ questId: 'minsk-loshitsa', cityId: '4', finishedAt: NOW - 5 * DAY })
    const view = await render(<Probe />)
    const guestKey = questFinishRecordKey('guest')
    expect(AsyncStorage.getItem).not.toHaveBeenCalledWith(guestKey)
    expect(mockSendAnalyticsEvent).not.toHaveBeenCalled()

    const holder: { publication?: ReturnType<typeof beginAuthPublication> } = {}
    await act(async () => { holder.publication = beginAuthPublication() })
    const publication = holder.publication
    if (!publication) throw new Error('fixture publication lease unavailable')
    try {
      await act(async () => { useAuthStore.setState({ authReady: true }) })
      expect(AsyncStorage.getItem).not.toHaveBeenCalledWith(guestKey)
      expect(mockSendAnalyticsEvent).not.toHaveBeenCalled()
      // Only a settled guest scope may consume the retained guest record.
      await act(async () => { publication.finish(true) })
      await waitFor(() => expect(mockSendAnalyticsEvent).toHaveBeenCalledTimes(1))
      expect(AsyncStorage.getItem).toHaveBeenCalledWith(guestKey)
      await waitFor(async () => {
        const stored = JSON.parse((await AsyncStorage.getItem(guestKey)) as string)
        expect(stored.returnReported).toBe(true)
      })
    } finally {
      await act(async () => { publication.finish(false) })
      await view.unmount()
    }
  })

  it('молчит, когда завершённых квестов не было', async () => {
    await render(<Probe />)
    await waitFor(() => expect(AsyncStorage.getItem).toHaveBeenCalledWith(questFinishRecordKey('guest')))
    expect(mockSendAnalyticsEvent).not.toHaveBeenCalled()
  })

  it('шлёт return_visit_after_finish один раз и помечает запись', async () => {
    await writeRecord({ questId: 'minsk-loshitsa', cityId: '4', finishedAt: NOW - 5 * DAY })

    await render(<Probe />)

    await waitFor(() => expect(mockSendAnalyticsEvent).toHaveBeenCalledTimes(1))
    expect(mockSendAnalyticsEvent).toHaveBeenCalledWith('return_visit_after_finish', {
      quest_id: 'minsk-loshitsa',
      city_id: '4',
      days_since_finish: 5,
    })

    await waitFor(async () => {
      const stored = JSON.parse((await AsyncStorage.getItem(questFinishRecordKey('guest'))) as string)
      expect(stored.returnReported).toBe(true)
    })

    // Второй заход по той же записи события уже не даёт.
    mockSendAnalyticsEvent.mockClear()
    jest.mocked(AsyncStorage.getItem).mockClear()
    await render(<Probe />)
    await waitFor(() => expect(AsyncStorage.getItem).toHaveBeenCalledWith(questFinishRecordKey('guest')))
    expect(mockSendAnalyticsEvent).not.toHaveBeenCalled()
  })

  it('чистит запись, вышедшую за окно наблюдения, вместо отправки события', async () => {
    await writeRecord({
      questId: 'minsk-loshitsa',
      cityId: '4',
      finishedAt: NOW - RETURN_VISIT_WINDOW_MS - DAY,
    })

    await render(<Probe />)

    await waitFor(() => expect(AsyncStorage.removeItem).toHaveBeenCalledWith(questFinishRecordKey('guest')))
    expect(mockSendAnalyticsEvent).not.toHaveBeenCalled()
  })
})
