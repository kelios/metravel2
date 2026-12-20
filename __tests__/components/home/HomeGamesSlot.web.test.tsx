import { render, screen, waitFor } from '@testing-library/react-native'

import HomeGamesSlot from '@/components/home/HomeGamesSlot.web'
import NativeHomeGamesSlot from '@/components/home/HomeGamesSlot'

let mockThrow = false
jest.mock('@/components/home/HomeGamesSection', () => {
  const { Text } = require('react-native')
  return function MockHomeGamesSection() {
    if (mockThrow) throw new Error('chunk failed')
    return <Text testID="home-games">games</Text>
  }
})

describe('HomeGamesSlot (#4283)', () => {
  beforeEach(() => {
    mockThrow = false
  })

  it('mounts the lazy section inside the marked slot', async () => {
    await render(<HomeGamesSlot />)
    expect(screen.getByTestId('home-games-slot').props.dataSet).toEqual({ homeGamesSlot: true })
    await waitFor(() => expect(screen.getByTestId('home-games')).toBeTruthy())
  })

  it('turns a failed chunk or render into the empty marker instead of breaking the weekend section', async () => {
    mockThrow = true
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    await render(<HomeGamesSlot />)
    await waitFor(() => expect(screen.getByTestId('home-games-empty').props.dataSet).toEqual({ homeGames: 'empty' }))
    error.mockRestore()
  })

  it('renders nothing in the apps: the games section is web-only until #4276', async () => {
    const { toJSON } = await render(<NativeHomeGamesSlot />)
    expect(toJSON()).toBeNull()
  })
})
