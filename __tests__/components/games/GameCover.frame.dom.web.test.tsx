import type React from 'react'

import { manifestToGameActivities } from '@/components/games/gameActivity'

// #4272 / #4295: обложка страницы занятия не уводит «Играть онлайн» под край окна.
// На web рамку задаёт CSS (3:2 по колонке, потолок по высоте окна), поэтому SSR и клиент
// рисуют одну и ту же рамку при любой ширине окна.
let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GameCover: typeof import('@/components/games/GameIntro').GameCover

const mockMedia: { height?: number; style?: Record<string, unknown> }[] = []
let mockWindow = { width: 1440, height: 900 }

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ ...mockWindow, scale: 1, fontScale: 1 }),
}))
jest.mock('@/components/ui/ImageCardMedia', () => (props: { height?: number; style?: Record<string, unknown> }) => {
  mockMedia.push(props)
  return null
})

const poland = manifestToGameActivities({
  revision: 'test', coloringIndexUrl: '/coloring.json', collections: [], decks: [], routeTasks: [],
  quizzes: [{ id: 'poland', dataUrl: '/poland.json', meta: {} }],
})[0]!

const nativeOs = require('react-native').Platform.OS

beforeAll(() => {
  require('react-native').Platform.OS = 'web'
  createElement = require('react').createElement
  testDom = require('@testing-library/react/pure')
  GameCover = require('@/components/games/GameIntro').GameCover
})

afterAll(() => {
  require('react-native').Platform.OS = nativeOs
})

afterEach(() => {
  testDom.cleanup()
  mockMedia.length = 0
})

it('caps the web cover frame by the window height with CSS, the same for any window width', () => {
  const frames = [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 0, height: 0 }].map(size => {
    mockWindow = size
    testDom.render(createElement(GameCover, { activity: poland }))
    const props = mockMedia.at(-1)!
    testDom.cleanup()
    return props.style
  })
  expect(frames[0]).toEqual({ height: 'auto', aspectRatio: 1.5, maxHeight: 'max(160px, min(35vh, 100vh - 540px))' })
  expect(frames[1]).toEqual(frames[0])
  expect(frames[2]).toEqual(frames[0])
})
