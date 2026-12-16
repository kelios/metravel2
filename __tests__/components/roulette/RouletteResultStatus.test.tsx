import { render } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { RouletteResultStatus } from '@/components/screens/roulette/RouletteResultStatus'
import { i18n } from '@/i18n'

describe('RouletteResultStatus', () => {
  const originalOS = Platform.OS

  beforeEach(async () => {
    Platform.OS = 'web'
    await i18n.changeLanguage('ru')
  })

  afterEach(async () => {
    Platform.OS = originalOS
    await i18n.changeLanguage('ru')
  })

  it('announces the result count as a polite heading', async () => {
    const view = await render(<RouletteResultStatus count={3} revision="11,12,13" />)
    const heading = view.getByTestId('roulette-results-status')
    expect(heading.props.accessibilityRole).toBe('header')
    expect(heading.props.accessibilityLiveRegion).toBe('polite')
    expect(heading.props.children).toBe('Нашлись 3 маршрута.')
  })

  it('uses the singular announcement for one route', async () => {
    const view = await render(<RouletteResultStatus count={1} revision="11" />)
    expect(view.getByTestId('roulette-results-status').props.children).toBe('Нашёлся 1 маршрут.')
  })

  it('announces the English count', async () => {
    await i18n.changeLanguage('en')
    const view = await render(<RouletteResultStatus count={1} revision="11" />)
    expect(view.getByTestId('roulette-results-status').props.children).toBe('Found 1 route.')
  })
})
