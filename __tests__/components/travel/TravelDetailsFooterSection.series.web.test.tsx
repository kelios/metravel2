/**
 * #3467: серия в подвале зависит от адреса самой статьи, а не от глобального.
 * Адрес из параметра закодирован, поэтому не-ASCII слаг сверяется в той же форме.
 */
let mockParam = 'zamok'
let mockPathname = '/travels/zamok'
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  usePathname: () => mockPathname,
  useLocalSearchParams: () => ({ param: mockParam }),
}))
jest.mock('@/components/travel/series/TravelSeriesSlots', () => {
  const { View } = jest.requireActual('react-native')
  return { PublicSeriesSlot: () => <View testID="series-slot" /> }
})
jest.mock('@/components/travel/TelegramDiscussionSection', () => () => null)
jest.mock('@/components/travel/ShareButtons', () => () => null)
jest.mock('@/components/travel/CTASection', () => () => null)
jest.mock('@/components/common/EmailSubscriptionForm', () => () => null)

import { render } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { TravelDetailsFooterSection } from '@/components/travel/details/sections/TravelDetailsFooterSection'
import type { Travel } from '@/types/types'

const originalOS = Platform.OS
beforeEach(() => { Platform.OS = 'web' })
afterEach(() => { Platform.OS = originalOS })

it.each([
  ['its own address', 'zamok', 'zamok', '/travels/zamok', true],
  ['a foreign global address', 'zamok', 'zamok', '/more', true],
  ['a non-ASCII slug', 'замок', 'замок', '/travels/замок', true],
  ['a numeric alias', 'zamok', '42', '/travels/42', false],
])('decides the series slot under %s', async (_name, slug, param, pathname, shown) => {
  mockParam = param
  mockPathname = pathname
  const travel = { id: 42, slug, publication_status: 'published', publish: true, moderation: true } as unknown as Travel
  const view = await render(<TravelDetailsFooterSection travel={travel} isMobile />)
  expect(view.queryByTestId('series-slot') !== null).toBe(shown)
})
