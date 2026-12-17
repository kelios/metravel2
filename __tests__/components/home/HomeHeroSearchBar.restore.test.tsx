import React from 'react'
import { Platform } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'

import HomeHeroSearchBar from '@/components/home/HomeHeroSearchBar'
import type { ThemedColors } from '@/hooks/useTheme'
import { readHomeSearchQuery } from '@/utils/homeSearchQuery'

const colors = {
  text: '#111111',
  textMuted: '#666666',
  border: '#cccccc',
  surface: '#ffffff',
  primary: '#0b6b4f',
  textOnPrimary: '#ffffff',
} as ThemedColors

describe('HomeHeroSearchBar query restore (#4162)', () => {
  const previousPlatform = Platform.OS

  beforeEach(() => {
    Platform.OS = 'web'
    window.sessionStorage.clear()
  })

  afterEach(() => {
    Platform.OS = previousPlatform
    window.sessionStorage.clear()
  })

  it('fills the field from the query submitted in this tab', async () => {
    window.sessionStorage.setItem('metravel.homeSearchQuery.v1', 'Wieliczka')
    const { getByLabelText } = await render(
      <HomeHeroSearchBar colors={colors} isMobile={false} onSubmit={jest.fn()} />,
    )
    expect(getByLabelText('Поиск маршрутов').props.value).toBe('Wieliczka')
    expect(readHomeSearchQuery()).toBe('Wieliczka')
  })

  it('stays empty in a fresh session', async () => {
    const { getByLabelText } = await render(
      <HomeHeroSearchBar colors={colors} isMobile={false} onSubmit={jest.fn()} />,
    )
    expect(getByLabelText('Поиск маршрутов').props.value).toBe('')
  })

  it('does not keep an unsent edit across a remount', async () => {
    window.sessionStorage.setItem('metravel.homeSearchQuery.v1', 'Wieliczka')
    const first = await render(
      <HomeHeroSearchBar colors={colors} isMobile={false} onSubmit={jest.fn()} />,
    )
    fireEvent.changeText(first.getByLabelText('Поиск маршрутов'), 'Wieliczka salt')
    first.unmount()

    const second = await render(
      <HomeHeroSearchBar colors={colors} isMobile={false} onSubmit={jest.fn()} />,
    )
    expect(second.getByLabelText('Поиск маршрутов').props.value).toBe('Wieliczka')
  })
})
