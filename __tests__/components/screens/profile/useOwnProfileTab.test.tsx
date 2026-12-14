import { act, renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { OWN_PROFILE_TABS, useOwnProfileTab } from '@/components/screens/profile/useOwnProfileTab'

const mockUseParams = jest.fn()
const mockSetParams = jest.fn()
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockUseParams(),
  useRouter: () => ({ setParams: mockSetParams }),
}))

const defaultOS = Platform.OS
const setPlatform = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value })
afterEach(() => {
  setPlatform(defaultOS)
  mockUseParams.mockReset()
  mockSetParams.mockReset()
})

it('writes own web tab state into the router and restores it on remount', async () => {
  setPlatform('web')
  mockUseParams.mockReturnValue({})
  const first = await renderHook(useOwnProfileTab)
  expect(first.result.current[0]).toBe('travels')
  await act(() => first.result.current[1]('history'))
  expect(mockSetParams).toHaveBeenLastCalledWith({ tab: 'history' })
  await first.unmount()
  mockUseParams.mockReturnValue({ tab: 'history' })
  const reloaded = await renderHook(useOwnProfileTab)
  expect(reloaded.result.current[0]).toBe('history')
  await act(() => reloaded.result.current[1]('travels'))
  expect(mockSetParams).toHaveBeenLastCalledWith({ tab: undefined })
})

it.each([{ tab: null }, { tab: 'unrecognized' }, { tab: ['history', 'favorites'] }])('falls back on invalid or ambiguous URL tab %j', async ({ tab }) => {
  setPlatform('web')
  mockUseParams.mockReturnValue({ tab })
  const { result } = await renderHook(useOwnProfileTab)
  expect(result.current[0]).toBe('travels')
})

it.each(OWN_PROFILE_TABS)('restores valid web URL tab %s', async (tab) => {
  setPlatform('web')
  mockUseParams.mockReturnValue({ tab })
  const { result } = await renderHook(useOwnProfileTab)
  expect(result.current[0]).toBe(tab)
})

it('keeps native tab choice in screen state without changing the route', async () => {
  setPlatform('ios')
  mockUseParams.mockReturnValue({ tab: 'favorites' })
  const { result } = await renderHook(useOwnProfileTab)
  expect(result.current[0]).toBe('travels')
  await act(async () => { result.current[1]('history') })
  expect(result.current[0]).toBe('history')
  expect(mockSetParams).not.toHaveBeenCalled()
})
