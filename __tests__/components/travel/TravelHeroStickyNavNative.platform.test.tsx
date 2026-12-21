import fs from 'fs'
import path from 'path'
import ts from 'typescript'
import type { ComponentType } from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { Platform } from 'react-native'
import type { TravelSectionLink } from '@/components/travel/sectionLinks'
import type { TravelHeroStickyNavNativeProps } from '@/components/travel/details/TravelHeroStickyNavNative.types'
import WebStickyNav from '@/components/travel/details/TravelHeroStickyNavNative.web'

// Resolve the real base module explicitly: Jest's default platform can differ
// from Metro's web resolution. The production shell still imports extensionless.
const NativeStickyNav = jest.requireActual('@/components/travel/details/TravelHeroStickyNavNative.tsx').default as
  ComponentType<TravelHeroStickyNavNativeProps>
const links = [
  { key: 'map', label: 'Карта', icon: 'map' },
  { key: 'description', label: 'Описание', icon: 'file-text' },
  { key: 'points', label: 'Точки', icon: 'list' },
] as TravelSectionLink[]

const initialOS = Platform.OS
afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: initialOS }))

it('has no runtime dependency from the web-only entry to native quick jumps', () => {
  const root = path.join(__dirname, '../../../components/travel/details')
  const stub = fs.readFileSync(path.join(root, 'TravelHeroStickyNavNative.web.tsx'), 'utf8')
  const emitted = ts.transpileModule(stub, { compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText
  expect(emitted).not.toMatch(/\bimport\s|\brequire\s*\(/)
  const shell = fs.readFileSync(path.join(root, 'TravelDetailsCriticalShell.tsx'), 'utf8')
  expect(shell).toContain("from './TravelHeroStickyNavNative'")
  expect(shell).toMatch(/const useNativeStickyNav\s*=\s*!!travel && isMobile && Platform\.OS !== 'web'/)
})

it('renders no duplicate native quick jumps on web with genuine eligible links', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  const onQuickJump = jest.fn()
  const tree = await render(<WebStickyNav sectionLinks={links} onQuickJump={onQuickJump} contentHorizontalPadding={16} activeKey="description" />)
  expect(tree.toJSON()).toBeNull()
  expect(onQuickJump).not.toHaveBeenCalled()
})

it.each(['android', 'ios'])('renders and activates real native sticky navigation on %s', async platform => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: platform })
  const onQuickJump = jest.fn()
  const tree = await render(<NativeStickyNav sectionLinks={links} onQuickJump={onQuickJump} contentHorizontalPadding={16} activeKey="description" />)
  for (const link of links) expect(tree.getByTestId(`travel-quick-jump-${link.key}`)).toBeTruthy()
  await fireEvent.press(tree.getByTestId('travel-quick-jump-points'))
  expect(onQuickJump).toHaveBeenCalledWith('points')
  expect(onQuickJump).toHaveBeenCalledTimes(1)
})
