import { getByRole, getByText, queryByRole } from '@testing-library/dom'
import '@testing-library/jest-dom'

function setup() {
  jest.resetModules()
  const React: typeof import('react') = require('react')
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => ({ text: '#123' }) }))
  jest.doMock('@/components/advent/AdventCountdown', () => () => null)
  const { default: AdventHeader } = require('@/components/advent/AdventHeader') as typeof import('@/components/advent/AdventHeader')
  const { createRoot } = require('react-dom/client') as typeof import('react-dom/client')
  const { i18n } = require('@/i18n') as typeof import('@/i18n')
  return { React, AdventHeader, createRoot, i18n }
}

describe('Advent progress on web (#4066)', () => {
  it('exposes current and maximum values with the same localized description as the visible counter', async () => {
    const { React, AdventHeader, createRoot, i18n } = setup()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const now = new Date('2026-12-14T12:00:00Z')
    try {
      await i18n.changeLanguage('ru')
      await React.act(async () => root.render(<AdventHeader openedCount={7} doneCount={3} streak={2} nextDoor={null} now={now} hydrated />))
      const bar = getByRole(host, 'progressbar', { name: 'Прогресс адвент-календаря' })
      expect(getByText(host, 'Открыто 7 из 24 дверец')).toBeVisible()
      expect(bar).toHaveAttribute('aria-valuemin', '0')
      expect(bar).toHaveAttribute('aria-valuenow', '7')
      expect(bar).toHaveAttribute('aria-valuemax', '24')
      expect(bar).toHaveAttribute('aria-valuetext', 'Открыто 7 из 24 дверец')

      await i18n.changeLanguage('en')
      await React.act(async () => root.render(<AdventHeader openedCount={24} doneCount={3} streak={2} nextDoor={null} now={new Date(now)} hydrated />))
      expect(queryByRole(host, 'progressbar', { name: 'Прогресс адвент-календаря' })).toBeNull()
      const complete = getByRole(host, 'progressbar', { name: 'Advent calendar progress' })
      expect(complete).toHaveAttribute('aria-valuenow', '24')
      expect(complete).toHaveAttribute('aria-valuemax', '24')
      expect(complete).toHaveAttribute('aria-valuetext', '24 of 24 doors opened')
    } finally {
      await React.act(async () => root.unmount())
      host.remove()
      await i18n.changeLanguage('ru')
    }
  })
})
