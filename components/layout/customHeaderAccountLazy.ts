import React, { lazy } from 'react'

const isHeaderAccountTestEnv =
  typeof process !== 'undefined' && process.env?.JEST_WORKER_ID !== undefined

export const CustomHeaderDesktopAccountSectionComp = isHeaderAccountTestEnv
  ? (require('./CustomHeaderDesktopAccountSection').default as React.ComponentType<any>)
  : lazy(() => import('./CustomHeaderDesktopAccountSection'))

export const CustomHeaderMobileAccountSectionComp = isHeaderAccountTestEnv
  ? (require('./CustomHeaderMobileAccountSection').default as React.ComponentType<any>)
  : lazy(() => import('./CustomHeaderMobileAccountSection'))

// #3573: само меню аккаунта нужно только по нажатию на якорь. Статический импорт
// в `CustomHeaderDesktopAccountSection` уводил его (и модель меню) в eager
// `_layout` на каждой странице; до первого нажатия шапку рисует лёгкая оболочка.
const loadAccountMenu = () => import('./AccountMenu')

/** Подгрузить код меню заранее — по наведению или фокусу на якорь. */
export const preloadAccountMenu = (): void => {
  // Голый import() из Metro может не иметь `.catch` (docs/NATIVE_COMPAT_RULES.md §3).
  void Promise.resolve(loadAccountMenu()).catch(() => undefined)
}

export const AccountMenuComp = lazy(loadAccountMenu)
