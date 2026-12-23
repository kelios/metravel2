import { render, fireEvent } from '@testing-library/react-native'
import { Text, Platform } from 'react-native'
import { TravelWeatherShell } from '@/components/travel/details/sections/TravelWeatherShell'

describe('shared weather section frame', () => {
  it.each(['ios','android','web'] as const)('keeps heading, deferred reveal, and content for %s', async platform => {
    const prior = Platform.OS
    try {
      Platform.OS = platform
      const props = { colors:{text:'#121212',surface:'#ffffff',border:'#eeeeee'}, styles:{}, setWeatherVisible:jest.fn() }
      const screen = await render(<TravelWeatherShell {...props} weatherVisible={false}><Text>Forecast fixture</Text></TravelWeatherShell>)
      expect(screen.getByText('Погода').props.accessibilityRole).toBe('header')
      expect(screen.queryByText('Forecast fixture')).toBeNull()
      await fireEvent.press(screen.getByText('Показать погоду'))
      expect(props.setWeatherVisible).toHaveBeenCalledWith(true)
      await screen.rerender(<TravelWeatherShell {...props} weatherVisible><Text>Forecast fixture</Text></TravelWeatherShell>)
      expect(screen.getByText('Forecast fixture')).toBeTruthy()
      expect(screen.queryByText('Показать погоду')).toBeNull()
    } finally { Platform.OS = prior }
  })
})
