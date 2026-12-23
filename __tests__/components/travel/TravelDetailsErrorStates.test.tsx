import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { LoadError } from '@/components/travel/details/TravelDetailsErrorStates'
import { Platform } from 'react-native'
import { classifyTravelLoadError } from '@/components/travel/details/travelLoadError'

const styles = {
  safeArea: {},
  errorContainer: {},
  errorTitle: {},
  errorText: {},
}

describe('TravelDetailsErrorStates', () => {
  it.each(['Не найдено', 'Не знойдзена', 'Не знайдено', 'Nie znaleziono', 'Not found'])('classifies by HTTP status regardless of locale: %s', message => {
    expect(classifyTravelLoadError({ status: 404, message }).kind).toBe('not-found')
    expect(classifyTravelLoadError({ status: 429, message, retryAfterHeader: '60' }))
      .toEqual({ kind: 'rate-limited', status:429, retryAfterHeader:'60' })
    expect(classifyTravelLoadError({ status: 403, message }).kind).toBe('generic')
    expect(classifyTravelLoadError(new Error(message)).kind).toBe('generic')
  })

  it('uses the native missing state only for a typed 404', async () => {
    const originalPlatform = Platform.OS
    try {
      Platform.OS = 'ios'
      const callbacks = { onRetry: jest.fn(), onGoHome: jest.fn(), onOpenSaved: jest.fn() }
      const screen = await render(<LoadError styles={styles} seoBlock={null}
        errorState={classifyTravelLoadError({ status:404, message:'generic' })} {...callbacks} />)
      expect(screen.getByText('Путешествие не найдено')).toBeTruthy()
      expect(screen.queryByText('Повторить')).toBeNull()
      await screen.rerender(<LoadError styles={styles} seoBlock={null}
        errorState={classifyTravelLoadError(new Error('Путешествие не найдено'))} {...callbacks} />)
      expect(screen.getByText('Повторить')).toBeTruthy()
    } finally { Platform.OS = originalPlatform }
  })

  it('shows the web missing article and search link only from an actual 404', async () => {
    const originalPlatform = Platform.OS
    Platform.OS = 'web'
    try {
      const callbacks = { onRetry: jest.fn(), onGoHome: jest.fn(), onOpenSaved: jest.fn() }
      const screen = await render(<LoadError
        styles={styles} seoBlock={null} errorState={classifyTravelLoadError({ status:404, message:"Transport failed" })} {...callbacks}
      />)

      expect(screen.getByText('Путешествие не найдено')).toBeTruthy()
      expect(screen.getByText('Перейти к поиску маршрутов')).toBeTruthy()
      expect(screen.queryByText('Повторить')).toBeNull()

      await screen.rerender(<LoadError styles={styles} seoBlock={null} errorState={classifyTravelLoadError(new Error("Not found"))} {...callbacks} />)
      expect(screen.queryByTestId('travel-not-found')).toBeNull()
      await fireEvent.press(screen.getByText('Повторить'))
      expect(callbacks.onRetry).toHaveBeenCalledTimes(1)

      await screen.rerender(<LoadError styles={styles} seoBlock={null} errorState={classifyTravelLoadError({ status:429 })} {...callbacks} />)
      expect(screen.queryByTestId('travel-not-found')).toBeNull()
      expect(screen.getByText('Повторить')).toBeTruthy()
    } finally {
      Platform.OS = originalPlatform
    }
  })

  it('routes an unsaved offline travel to the saved-content library', async () => {
    const onOpenSaved = jest.fn()
    const screen = await render(
      <LoadError
        styles={styles}
        seoBlock={null}
        errorState={classifyTravelLoadError(new Error("OFFLINE_CONTENT_NOT_SAVED"))}
        onRetry={jest.fn()}
        onGoHome={jest.fn()}
        onOpenSaved={onOpenSaved}
      />,
    )

    expect(screen.getByText('Этот материал не сохранён')).toBeTruthy()
    await fireEvent.press(screen.getByText('Открыть сохранённое'))
    expect(onOpenSaved).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Повторить')).toBeNull()
  })
})
