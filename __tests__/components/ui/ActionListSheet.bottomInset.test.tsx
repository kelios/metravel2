import React from 'react'
import { Platform, StyleSheet } from 'react-native'
import { render } from '@testing-library/react-native'

import ActionListSheet from '@/components/ui/ActionListSheet'
import { WEB_BOTTOM_CHROME_INSET } from '@/components/layout/bottomChromeInset'

const mockInsets = { top: 0, bottom: 0, left: 0, right: 0 }
jest.mock('@/hooks/useSafeAreaInsetsSafe', () => ({
  useSafeAreaInsetsSafe: () => mockInsets,
}))

// #2153 / MOBILE-INSETS-001: нижний отступ листа — из единственного источника
// резерва (#2097), а не из собственной константы высоты дока. Константа 58
// поднимала лист над краем там, где дока нет (чат, мастер, desktop).
describe('ActionListSheet: нижний отступ панели', () => {
  const originalOS = Platform.OS

  afterEach(() => {
    Platform.OS = originalOS
    mockInsets.bottom = 0
  })

  const sheetStyles = async () => {
    const { getByTestId } = await render(<ActionListSheet visible onClose={jest.fn()} title="Действия" />)
    return {
      panel: StyleSheet.flatten(getByTestId('bottom-sheet-panel').props.style),
      root: StyleSheet.flatten(getByTestId('bottom-sheet-root').props.style),
    }
  }
  const panelStyle = async () => (await sheetStyles()).panel

  it('web: отступ — CSS-резерв дока и плашек, без литерала высоты дока', async () => {
    Platform.OS = 'web'
    const { root } = await sheetStyles()
    expect(root.paddingBottom).toBe(WEB_BOTTOM_CHROME_INSET)
    expect(String(root.paddingBottom)).toContain('var(--mt-dock-h, 0px)')
  })

  // #4387: margin панели не уменьшает базу процентного maxHeight — лист 90% над
  // cookie-плашкой (390×844) вставал верхом на y=-68 и прятал ✕. Резерв — padding
  // корня: проценты панели меряются от высоты над доком и плашкой.
  it('web: процентный maxHeight панели меряется от высоты над резервом, а не от всего экрана', async () => {
    Platform.OS = 'web'
    const { root, panel } = await sheetStyles()
    expect(panel.marginBottom ?? 0).toBe(0)
    expect(String(panel.maxHeight)).toMatch(/%$/)
    expect(root.paddingBottom).toBe(WEB_BOTTOM_CHROME_INSET)
  })

  it('native: верх корня — safe-area выреза, шапка листа не уходит под него', async () => {
    Platform.OS = 'ios'
    mockInsets.top = 47
    try {
      const { root } = await sheetStyles()
      expect(root.paddingTop).toBe(47)
    } finally {
      mockInsets.top = 0
    }
  })

  it('native: Modal лежит поверх дока — отступа от края нет, низ панели резервирует home indicator', async () => {
    Platform.OS = 'ios'
    mockInsets.bottom = 34
    const style = await panelStyle()
    expect(style.marginBottom ?? 0).toBe(0)
    expect(style.paddingBottom).toBe(34)
  })

  it('native без нижней safe-area: остаётся базовый зазор панели', async () => {
    Platform.OS = 'android'
    mockInsets.bottom = 0
    const style = await panelStyle()
    expect(style.marginBottom ?? 0).toBe(0)
    expect(style.paddingBottom).toBe(16)
  })
})
