import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { LoadError } from '@/components/travel/details/TravelDetailsErrorStates'
import { Platform } from 'react-native'

const styles = {
  safeArea: {},
  errorContainer: {},
  errorTitle: {},
  errorText: {},
}

describe('TravelDetailsErrorStates', () => {
  it('shows the web missing article and search link only from an actual 404', async () => {
    const originalPlatform = Platform.OS
    Platform.OS = 'web'
    try {
      const callbacks = { onRetry: jest.fn(), onGoHome: jest.fn(), onOpenSaved: jest.fn() }
      const screen = await render(<LoadError
        styles={styles} seoBlock={null} errorStatus={404}
        errorMessage="Transport failed" {...callbacks}
      />)

      expect(screen.getByText('Путешествие не найдено')).toBeTruthy()
      expect(screen.getByText('Перейти к поиску маршрутов')).toBeTruthy()
      expect(screen.queryByText('Повторить')).toBeNull()

      await screen.rerender(<LoadError styles={styles} seoBlock={null} errorMessage="Not found" {...callbacks} />)
      expect(screen.queryByTestId('travel-not-found')).toBeNull()
      await fireEvent.press(screen.getByText('Повторить'))
      expect(callbacks.onRetry).toHaveBeenCalledTimes(1)

      await screen.rerender(<LoadError styles={styles} seoBlock={null} errorStatus={429} {...callbacks} />)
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
        errorMessage="OFFLINE_CONTENT_NOT_SAVED"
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
