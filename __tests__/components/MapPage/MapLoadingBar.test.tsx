import React from 'react'
import { Platform } from 'react-native'
import { render } from '@testing-library/react-native'

import { MapLoadingBar } from '@/components/MapPage/MapLoadingBar'

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({ primary: '#356dc8', accent: '#33a693' }),
}))

describe('map data loading announcement (#4039)', () => {
  const originalPlatform = Platform.OS

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform })
  })

  it.each(['web', 'ios', 'android'])('exposes loading and refetch, never announces its faded bar (%s)', async (platform) => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: platform })
    const view = await render(<MapLoadingBar visible={false} />)
    const loading = () => view.queryByRole('progressbar')
    expect(loading()).toBeNull()

    await view.rerender(<MapLoadingBar visible />)
    expect(loading()).toBeTruthy()
    if (platform === 'web') expect(loading()?.props['aria-busy']).toBe(true)

    await view.rerender(<MapLoadingBar visible={false} />)
    expect(loading()).toBeNull()
    await view.rerender(<MapLoadingBar visible />)
    expect(loading()).toBeTruthy()
    await view.unmount()
  })
})
