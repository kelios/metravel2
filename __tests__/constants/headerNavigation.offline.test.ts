type HeaderNavigationModule = typeof import('@/constants/headerNavigation')

const loadNavigation = (platform: string): HeaderNavigationModule => {
  let navigation: HeaderNavigationModule | undefined
  jest.isolateModules(() => {
    Object.defineProperty(require('react-native').Platform, 'OS', { configurable: true, value: platform })
    navigation = require('@/constants/headerNavigation')
  })
  return navigation!
}

it('shares the public offline route between web menus, without making it a top-level desktop section', () => {
  const { SUPPLEMENTARY_NAV_ITEMS, HEADER_NAV_ITEMS, DESKTOP_BAR_NAV_ITEMS } = loadNavigation('web')
  expect(SUPPLEMENTARY_NAV_ITEMS.find(({ path }) => path === '/offline')?.label).toBe('Офлайн-материалы')
  expect(HEADER_NAV_ITEMS.map(({ path }) => path)).not.toContain('/offline')
  expect(DESKTOP_BAR_NAV_ITEMS.map(({ path }) => path)).not.toContain('/offline')
})

it.each(['android', 'ios'])('leaves the %s Settings entry as the existing entry point', (platform) => {
  expect(loadNavigation(platform).SUPPLEMENTARY_NAV_ITEMS.map(({ path }) => path)).not.toContain('/offline')
})
