/** #4561: чипы проверенного маршрута — общий `ui/Chip`: выбор слышен скринридеру на вебе. */
import type React from 'react'
import { EMPTY_VERIFIED_ROUTE_FILTER } from '@/utils/questVerifiedRoute'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let Filter: typeof import('@/screens/tabs/QuestsVerifiedRouteFilter').default

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  Filter = require('@/screens/tabs/QuestsVerifiedRouteFilter').default
})

afterEach(() => testDom.cleanup())

it('announces the chosen chip and clears it on the second press', () => {
  const onChange = jest.fn()
  const { getByTestId } = testDom.render(createElement(Filter, {
    filter: { ...EMPTY_VERIFIED_ROUTE_FILTER, stairs: 'no' }, onChange,
  }))
  expect(getByTestId('quests-route-stairs-no').getAttribute('aria-pressed')).toBe('true')
  expect(getByTestId('quests-route-stairs-yes').getAttribute('aria-pressed')).toBe('false')
  testDom.fireEvent.click(getByTestId('quests-route-stairs-no'))
  expect(onChange).toHaveBeenLastCalledWith(EMPTY_VERIFIED_ROUTE_FILTER)
  testDom.fireEvent.click(getByTestId('quests-route-mode-bike'))
  expect(onChange).toHaveBeenLastCalledWith({ ...EMPTY_VERIFIED_ROUTE_FILTER, stairs: 'no', mode: 'bike' })
})

it('renders nothing when the owner offers no verified routes to filter by', () => {
  const { container } = testDom.render(createElement(Filter, {}))
  expect(container.childNodes).toHaveLength(0)
})
