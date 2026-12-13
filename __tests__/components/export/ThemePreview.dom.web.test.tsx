import type React from 'react'
import type { Root } from 'react-dom/client'
import type { PdfThemeName } from '@/components/export/ThemePreview'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let useState: typeof import('react').useState
let createRoot: typeof import('react-dom/client').createRoot
let ThemePreview: React.ComponentType<{
  selectedTheme: PdfThemeName
  onThemeSelect: (theme: PdfThemeName) => void
}>
let changeLanguage: (locale: string) => Promise<unknown>
let originalLanguage: string
let isPremium = true
const mockPaywall = jest.fn()
const mockUnlock = jest.fn()

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/hooks/usePdfPremium', () => ({
    usePdfPremium: () => ({ isPremium, trackPaywallView: mockPaywall, requireUnlock: mockUnlock }),
  }))
  ;({ createElement, act, useState } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ThemePreview = require('@/components/export/ThemePreview').default
  const { i18n } = require('@/i18n')
  originalLanguage = i18n.language
  changeLanguage = i18n.changeLanguage.bind(i18n)
})

let container: HTMLDivElement
let root: Root
beforeEach(async () => {
  mockPaywall.mockClear()
  mockUnlock.mockClear()
  await changeLanguage('en')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  await changeLanguage(originalLanguage)
})

function Picker({ initial }: { initial: PdfThemeName }) {
  const [theme, setTheme] = useState(initial)
  return createElement(ThemePreview, { selectedTheme: theme, onThemeSelect: setTheme })
}

const readGroup = () => container.querySelector<HTMLElement>('[role="radiogroup"]')!
const readOption = (group: HTMLElement, role: string, label: string) =>
  group.querySelector<HTMLElement>(`[role="${role}"][aria-label="${label}"]`)!

it('names one group, selects Ocean then Watercolor and keeps one tab stop', async () => {
  isPremium = true
  await act(async () => root.render(createElement(Picker, { initial: 'minimal' })))
  const group = readGroup()
  expect(container.querySelectorAll('[role="radiogroup"]')).toHaveLength(1)
  expect(document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent).toMatch(/theme/i)
  const ocean = readOption(group, 'radio', 'Ocean')
  const watercolor = readOption(group, 'radio', 'Watercolor')
  expect(ocean.getAttribute('aria-checked')).toBe('false')
  await act(async () => ocean.click())
  expect(ocean.getAttribute('aria-checked')).toBe('true')
  expect(ocean.tabIndex).toBe(0)
  expect(watercolor.tabIndex).toBe(-1)
  ocean.focus()
  await act(async () => { ocean.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'End' })) })
  expect(document.activeElement).toBe(watercolor)
  expect(watercolor.getAttribute('aria-checked')).toBe('true')
  expect(ocean.getAttribute('aria-checked')).toBe('false')
  expect(group.querySelectorAll('[role="radio"][tabindex="0"]')).toHaveLength(1)
  expect(mockPaywall).not.toHaveBeenCalled()
})

it('keeps locked themes out of radio navigation and activates the existing upsell only on click', async () => {
  isPremium = false
  await act(async () => root.render(createElement(Picker, { initial: 'dark' })))
  const group = readGroup()
  const dark = readOption(group, 'radio', 'Dark')
  const classic = readOption(group, 'radio', 'Classic')
  const ocean = readOption(group, 'button', 'Ocean — Premium Template')
  expect(ocean.tabIndex).toBe(0)
  expect(ocean.hasAttribute('aria-checked')).toBe(false)
  dark.focus()
  await act(async () => { dark.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowRight' })) })
  expect(document.activeElement).toBe(classic)
  expect(classic.getAttribute('aria-checked')).toBe('true')
  expect(mockPaywall).not.toHaveBeenCalled()
  await act(async () => ocean.click())
  expect(mockPaywall).toHaveBeenCalledWith('ocean')
  expect(mockUnlock).not.toHaveBeenCalled()
  expect(classic.getAttribute('aria-checked')).toBe('true')
})
