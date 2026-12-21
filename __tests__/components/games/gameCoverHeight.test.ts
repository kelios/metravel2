import { Platform } from 'react-native'

import { gameCoverHeight } from '@/components/games/GameIntro'

// #4272 / #4295: на native обложка 3:2 по колонке, но не выше 35% окна (не ниже 160).
describe('gameCoverHeight', () => {
  const os = Platform.OS
  afterEach(() => { Platform.OS = os })

  it('keeps 3:2 by the column on a phone and caps a tall cover by the window height', () => {
    Platform.OS = 'ios'
    expect(gameCoverHeight(390, 844)).toBe(239)
    expect(gameCoverHeight(1024, 768)).toBe(269)
    expect(gameCoverHeight(1024, 300)).toBe(160)
  })

  it('leaves the web height as the column hint: the frame is capped by CSS', () => {
    Platform.OS = 'web'
    expect(gameCoverHeight(1440, 900)).toBe(459)
  })
})
