import { render } from '@testing-library/react-native'
import { Platform } from 'react-native'
import TravelDetailsAccessibilityChrome from '@/components/travel/details/TravelDetailsAccessibilityChrome'

const mockGroupLoad = jest.fn()
jest.mock('@/components/travel/details/travelAccessibilityModules', () => {
  mockGroupLoad()
  return { __esModule: true, default: () => null }
})

it.each([
  ['ios', true, 'Loaded'],
  ['android', true, 'Loaded'],
  ['web', false, ''],
] as const)('does not request the deferred article chrome on %s when not needed', (platform, show, announcement) => {
  const descriptor = Object.getOwnPropertyDescriptor(Platform, 'OS')!
  Object.defineProperty(Platform, 'OS', { configurable: true, value: platform })
  try {
    const props = { showSkipToContentLink: show, announcement, announcementPriority: 'polite' as const }
    render(<TravelDetailsAccessibilityChrome {...props} />)
    expect(mockGroupLoad).not.toHaveBeenCalled()
  } finally {
    Object.defineProperty(Platform, 'OS', descriptor)
  }
})
