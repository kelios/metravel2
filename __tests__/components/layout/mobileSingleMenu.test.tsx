import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'

import BottomDock from '@/components/layout/BottomDock'
import { requestOpenDockMore } from '@/components/layout/bottomDockItemDefs'
import { BOTTOM_DOCK_MORE_MENU_SECTIONS } from '@/components/layout/bottomDockModel'
import { buildBottomDockMoreSections } from '@/components/layout/bottomDockMoreSections'
import { BOTTOM_DOCK_SECTION_PATHS } from '@/constants/bottomDockRoutes'
import { TRAVEL_NOTE_CREATE_HREF } from '@/utils/travelArticleCreateIntent'
import { DESKTOP_BAR_NAV_ITEMS, HEADER_NAV_ITEMS, SUPPLEMENTARY_NAV_ITEMS } from '@/constants/headerNavigation'

// #2779: на телефоне одно меню — лист «Ещё». Кнопка меню шапки открывает его же,
// а навигационные пункты листа выводятся из того же `HEADER_NAV_ITEMS`, что и
// строка desktop-шапки. Раньше у шапки и листа были свои списки, и наборы
// разошлись: «Попутчики» жили только в одном, «Вы смотрели» — только в другом.

const mockAuth = {
  isAuthenticated: false,
  isSuperuser: false,
  userId: null as number | null,
  username: '',
  logout: jest.fn(async () => true),
}
jest.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuth }))
const mockRouter = { push: jest.fn(), navigate: jest.fn() }
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/quests',
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    const ReactLib = require('react')
    ReactLib.useEffect(() => effect(), [effect])
  },
}))
jest.mock('@/hooks/useDeferredUnreadCount', () => ({
  useDeferredUnreadCount: () => ({ count: 3 }),
}))
jest.mock('@/utils/externalLinks', () => ({
  openExternalUrl: jest.fn(async () => true),
  openExternalUrlInNewTab: jest.fn(),
}))

const DOCK_ROOTS = new Set<string>(BOTTOM_DOCK_SECTION_PATHS)
const sheetItems = (os: string, auth = {}) => buildBottomDockMoreSections(auth, os).flatMap((section) => section.items)

describe('одно меню телефона (#2779)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    Object.assign(mockAuth, { isAuthenticated: false, isSuperuser: false, userId: null, username: '' })
  })

  it('каждый пункт навигации шапки, кроме корней дока, есть в листе «Ещё» — тем же адресом и подписью', () => {
    const primary = BOTTOM_DOCK_MORE_MENU_SECTIONS.find((section) => section.key === 'primary')!.items
    const expected = HEADER_NAV_ITEMS.filter((item) => !DOCK_ROOTS.has(item.path))
    expect(expected.length).toBeGreaterThan(0)
    for (const item of expected) {
      expect(primary).toContainEqual(expect.objectContaining({ route: item.path, label: item.label }))
    }
  })

  it('дополнительные пункты («Новости и объявления», «Вы смотрели»…) — один список с меню аккаунта desktop', () => {
    const primary = BOTTOM_DOCK_MORE_MENU_SECTIONS.find((section) => section.key === 'primary')!.items
    expect(SUPPLEMENTARY_NAV_ITEMS.map((item) => item.path)).toEqual(expect.arrayContaining(['/articles', '/history']))
    for (const item of SUPPLEMENTARY_NAV_ITEMS) {
      expect(primary).toContainEqual(expect.objectContaining({ route: item.path, label: item.label }))
    }
  })

  it('«Беларусь», «Места», «Новости и объявления» несут короткое пояснение раздела', () => {
    const primary = BOTTOM_DOCK_MORE_MENU_SECTIONS.find((section) => section.key === 'primary')!.items
    const hintOf = (route: string) => primary.find((item) => item.route === route)?.hint
    expect(hintOf('/travelsby')).toBe('Маршруты по Беларуси')
    expect(hintOf('/places')).toBe('Замки, музеи, природа на карте')
    expect(hintOf('/articles')).toBe('Новости проекта MeTravel, объявления и конкурсы.')
  })

  it('строка desktop-шапки — подмножество того же источника', () => {
    for (const item of DESKTOP_BAR_NAV_ITEMS) expect(HEADER_NAV_ITEMS).toContain(item)
  })

  it.each(['web', 'ios', 'android'])('%s: в листе есть «Попутчики», «Travel-блогеры», «Вы смотрели», «Создать маршрут», тема и язык', (os) => {
    const labels = sheetItems(os).map((item) => item.label)
    expect(labels).toEqual(
      expect.arrayContaining([
        'Беларусь', 'Места', 'Попутчики', 'Случайный маршрут', 'Новости и объявления', 'Travel-блогеры Беларуси',
        'Вы смотрели', 'Создать маршрут', 'Тема оформления', 'Язык интерфейса',
      ]),
    )
  })

  it.each(['web', 'ios', 'android'])('%s: в листе нет того, что уже есть в доке, и нет повторов', (os) => {
    const items = sheetItems(os, { isAuthenticated: true, userId: 7, username: 'Юля' })
    const routes = items.flatMap((item) => (typeof item.route === 'string' ? [item.route] : []))
    for (const root of DOCK_ROOTS) expect(routes).not.toContain(root)
    expect(items.map((item) => item.label)).not.toContain('Профиль')
    const keys = items.map((item) => item.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('гость видит три группы, книги первыми в каталогах, а вход остаётся в шапке и доке', () => {
    const sections = buildBottomDockMoreSections({}, 'ios')
    expect(sections.map((section) => section.key)).toEqual(['personal', 'catalogs', 'about'])
    expect(sheetItems('ios').map((item) => item.key)).not.toContain('login')
    const catalogs = buildBottomDockMoreSections({}, 'web').find((section) => section.key === 'catalogs')
    expect(catalogs?.items[0]).toEqual(expect.objectContaining({ key: 'books', route: '/books' }))
    expect(sections.find((section) => section.key === 'about')?.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ route: '/contact' }), expect.objectContaining({ route: '/terms' })]),
    )
  })

  it('вошедшему лист несёт пункты меню аккаунта: сообщения со счётчиком и выход', () => {
    const account = buildBottomDockMoreSections({ isAuthenticated: true, userId: 7, username: 'Юля', unreadCount: 3 }, 'ios')
      .find((section) => section.key === 'personal')!.items.filter((item) => item.accountTarget)
    expect(account).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'messages', label: 'Сообщения (3)', unreadCount: 3 }),
        expect.objectContaining({ key: 'my-travels', accountTarget: { kind: 'route', path: '/metravel' } }),
        expect.objectContaining({ key: 'logout', accountTarget: { kind: 'logout' } }),
      ]),
    )
    expect(account.map((item) => item.key)).not.toContain('profile')
    expect(account.map((item) => item.key)).not.toContain('travel-new')
    // #2829: «Короткая заметка» — в навигации листа рядом с «Создать маршрут», без дубля в аккаунте.
    expect(account.map((item) => item.key)).not.toContain('travel-note')
    const personal = buildBottomDockMoreSections({ isAuthenticated: true, userId: 7 }, 'ios')[0].items
    const personalKeys = personal.map((item) => item.key)
    expect(personalKeys.indexOf('travel-note')).toBe(personalKeys.indexOf('travel-new') + 1)
    // Литерал дока (модель не тянет строитель в стартовый граф) обязан совпадать со строителем.
    expect(personal.find((item) => item.key === 'travel-note')?.route).toBe(TRAVEL_NOTE_CREATE_HREF)
  })

  it('кнопка меню шапки открывает тот же лист, что и пункт дока', async () => {
    const { getByTestId, queryByTestId } = await render(<BottomDock />)
    expect(queryByTestId('footer-more-sheet-native')).toBeNull()

    let opened = false
    await act(() => {
      opened = requestOpenDockMore()
    })

    expect(opened).toBe(true)
    expect(getByTestId('footer-more-sheet-native')).toBeTruthy()
    expect(getByTestId('footer-more-section-personal')).toBeTruthy()
    expect(getByTestId('footer-more-section-catalogs')).toBeTruthy()
    expect(getByTestId('footer-more-section-about')).toBeTruthy()
    expect(getByTestId('footer-more-item-trips')).toBeTruthy()
    expect(getByTestId('footer-more-item-history')).toBeTruthy()
    expect(queryByTestId('footer-more-item-profile')).toBeNull()
  })

  it('«Тема оформления» открывается подэкраном листа, лист не закрывается', async () => {
    const { getByTestId } = await render(<BottomDock />)
    await fireEvent.press(getByTestId('footer-item-more'))
    await fireEvent.press(getByTestId('footer-more-item-theme'))
    expect(getByTestId('footer-more-theme-back')).toBeTruthy()
    expect(getByTestId('footer-more-sheet-native')).toBeTruthy()
    await fireEvent.press(getByTestId('footer-more-theme-back'))
    expect(getByTestId('footer-more-item-theme')).toBeTruthy()
  })

  it('«Выход» из листа после logout ведёт на главную, как desktop-меню', async () => {
    Object.assign(mockAuth, { isAuthenticated: true, userId: 7, username: 'Юля' })
    const { getByTestId, queryByTestId } = await render(<BottomDock />)
    await fireEvent.press(getByTestId('footer-item-more'))
    await act(async () => {
      await fireEvent.press(getByTestId('footer-more-item-logout'))
    })
    expect(mockAuth.logout).toHaveBeenCalledTimes(1)
    expect(mockRouter.push).toHaveBeenCalledWith('/')
    expect(queryByTestId('footer-more-sheet-native')).toBeNull()
  })

  // #3530 (F-01 QA 1.0.6): запрос согласия обещает изменить ответ «в настройках», а
  // гость не попадал на `/settings` ни одним путём приложения.
  it.each([
    ['гость', {}],
    ['вошедший', { isAuthenticated: true, userId: 7, username: 'Юля' }],
  ])('%s: в листе приложения есть «Настройки» рядом с темой и языком', (_who, auth) => {
    const personal = buildBottomDockMoreSections(auth, 'ios').find((section) => section.key === 'personal')!.items
    const settings = personal.slice(personal.findIndex((item) => item.key === 'settings'))
    expect(settings.map((item) => item.key)).toEqual(['settings', 'theme', 'language'])
    expect(settings[0]).toEqual(expect.objectContaining({ label: 'Настройки', route: '/settings', iconName: 'settings' }))
    expect(settings[0].action).toBeUndefined()
  })

  it('гость открывает «Настройки» из листа «Ещё», лист закрывается', async () => {
    const { getByTestId, queryByTestId } = await render(<BottomDock />)
    await fireEvent.press(getByTestId('footer-item-more'))
    await fireEvent.press(getByTestId('footer-more-item-settings'))
    expect(mockRouter.push).toHaveBeenCalledWith('/settings')
    expect(queryByTestId('footer-more-sheet-native')).toBeNull()
  })

  it('на сайте пункта «Настройки» в листе нет: согласием там управляет «Настройки cookies»', () => {
    jest.isolateModules(() => {
      const ReactNative = require('react-native')
      const original = ReactNative.Platform.OS
      ReactNative.Platform.OS = 'web'
      try {
        const webModel = require('@/components/layout/bottomDockModel')
        const items = webModel.BOTTOM_DOCK_MORE_MENU_SECTIONS.flatMap((section: { items: unknown[] }) => section.items) as {
          key: string
          route?: string
        }[]
        expect(items.map((item) => item.route)).not.toContain('/settings')
        expect(items.map((item) => item.route)).toContain('/cookies')
        expect(items.map((item) => item.key)).toEqual(expect.arrayContaining(['theme', 'language']))
      } finally {
        ReactNative.Platform.OS = original
      }
    })
  })

  it('вошедший видит в листе счётчик непрочитанных у «Сообщений»', async () => {
    Object.assign(mockAuth, { isAuthenticated: true, userId: 7, username: 'Юля' })
    const { getByTestId, getByText } = await render(<BottomDock />)
    await fireEvent.press(getByTestId('footer-item-more'))
    expect(getByTestId('footer-more-item-messages')).toBeTruthy()
    expect(getByText('Сообщения (3)')).toBeTruthy()
  })
  it('filters visible guest menu groups by localized synonym, hides empty groups and clears without exposing account actions', async () => {
    const screen = await render(<BottomDock />)
    await fireEvent.press(screen.getByTestId('footer-item-more'))
    const input = screen.getByTestId('footer-more-search')
    await fireEvent.changeText(input, 'конкурс')
    expect(screen.getByTestId('footer-more-item-articles')).toBeTruthy()
    expect(screen.queryByTestId('footer-more-section-personal')).toBeNull()
    expect(screen.queryByTestId('footer-more-section-catalogs')).toBeNull()
    expect(screen.queryByTestId('footer-more-item-logout')).toBeNull()
    await fireEvent.changeText(input, 'несуществующий пункт')
    expect(screen.getByTestId('more-search-no-results')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('footer-more-search-clear'))
    expect(screen.getByTestId('footer-more-section-personal')).toBeTruthy()
    expect(screen.getByTestId('footer-more-section-catalogs')).toBeTruthy()
    expect(screen.queryByTestId('footer-more-item-logout')).toBeNull()
    await fireEvent.press(screen.getByTestId('footer-more-item-theme'))
    expect(screen.getByTestId('footer-more-theme-back')).toBeTruthy()
    expect(screen.queryByTestId('footer-more-search')).toBeNull()
  })

})
