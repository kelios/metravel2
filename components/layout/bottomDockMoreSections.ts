import { Platform } from 'react-native'

import { isNavRouteAvailable } from '@/constants/platformNavRoutes'
import { buildAccountMenuModel, type AccountMenuEntry, type AccountMenuInput } from './accountMenuModel'
import {
  BOTTOM_DOCK_MORE_MENU_SECTIONS,
  type BottomDockMoreMenuItem,
  type BottomDockMoreMenuSection,
} from './bottomDockModel'

export type BottomDockMoreAccountState = Partial<
  Pick<AccountMenuInput, 'isAuthenticated' | 'isSuperuser' | 'userId' | 'username' | 'unreadCount'>
>

export type MoreSectionKey = 'personal' | 'catalogs' | 'about'
type MoreSection = BottomDockMoreMenuSection & { key: MoreSectionKey }

const PERSONAL_NAV_KEYS = new Set(['offline', 'history', 'travel-new', 'travel-note'])
const ABOUT_NAV_KEYS = new Set(['app', 'about', 'articles', 'external-instagram'])

const toAccountItem = (entry: AccountMenuEntry): BottomDockMoreMenuItem => ({
  key: entry.key,
  label: entry.title,
  accessibilityLabel: entry.accessibilityLabel ?? entry.title,
  iconName: entry.icon,
  accountTarget: entry.target,
  ...(entry.unreadCount !== undefined ? { unreadCount: entry.unreadCount } : null),
})

/**
 * Секции листа «Ещё» — единственного меню телефона (#2779) — для текущего
 * пользователя: «Моё», «Каталоги» и «О проекте».
 *
 * Секция аккаунта — из общей модели меню аккаунта (`buildAccountMenuModel`, та же,
 * что у desktop-меню), без «Личного кабинета» (он — пункт «Профиль» дока) и без
 * пунктов, которые уже есть в навигации листа («Создать маршрут»). Ролевые пункты
 * (#2152) остаются в группе «Моё». Вход гостя остаётся в шапке и «Профиле» дока.
 *
 * Пункты, недоступные на платформе (настройки cookies на native, #2135), отсекает
 * общая политика `isNavRouteAvailable` — одна для всех веток листа.
 *
 * Считается при показе листа, чтобы подпись шла на текущем языке. Отдельный модуль,
 * а не `bottomDockModel.ts`: ту модель (ради константы высоты дока) импортирует
 * `constants/layout.ts` из entry-чанка, а модель меню аккаунта туда тянуть незачем —
 * лист «Ещё» грузится вместе с доком.
 */
export function buildBottomDockMoreSections(
  state: BottomDockMoreAccountState,
  platform: string = Platform.OS,
): MoreSection[] {
  const [primary, settings, documents] = BOTTOM_DOCK_MORE_MENU_SECTIONS
  const primaryKeys = new Set(primary.items.map((item) => item.key))
  const account = buildAccountMenuModel({
    surface: 'mobile',
    platform,
    isAuthenticated: Boolean(state.isAuthenticated),
    isSuperuser: state.isSuperuser,
    userId: state.userId,
    username: state.username,
    favoritesCount: 0,
    unreadCount: state.unreadCount ?? 0,
  })
  const accountItems = [...account.travels, ...account.account]
    .filter((entry) => !primaryKeys.has(entry.key) && entry.key !== 'settings')
    .map(toAccountItem)

  const catalogItems = primary.items.filter((item) => !PERSONAL_NAV_KEYS.has(item.key) && !ABOUT_NAV_KEYS.has(item.key))
  const sections: MoreSection[] = [
    { key: 'personal', items: [...accountItems, ...primary.items.filter((item) => PERSONAL_NAV_KEYS.has(item.key)), ...settings.items] },
    { key: 'catalogs', items: [
      ...catalogItems.filter((item) => item.key === 'books'),
      ...catalogItems.filter((item) => item.key !== 'books'),
    ] },
    { key: 'about', items: [...primary.items.filter((item) => ABOUT_NAV_KEYS.has(item.key)), ...documents.items] },
  ]

  return sections
    .map((section) => ({
      key: section.key,
      items: section.items.filter((item) => item.route === undefined || isNavRouteAvailable(item.route, platform)),
    }))
    .filter((section) => section.items.length > 0)
}
