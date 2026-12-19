const mockOpenExternalUrl = jest.fn()
const mockStartBrowserFileDownload = jest.fn()
jest.mock('@/utils/externalLinks', () => ({
  openExternalUrl: (...args: unknown[]) => mockOpenExternalUrl(...args),
  startBrowserFileDownload: (url: string) => mockStartBrowserFileDownload(url),
}))

describe('gameFileAction platform pair (#4274)', () => {
  it('downloads in the tab on the site with the site origin', async () => {
    const { startGameFileAction } = require('@/utils/games/gameFileAction.web')
    mockStartBrowserFileDownload.mockReturnValue(true)
    await expect(startGameFileAction('/travel-games-media/book.pdf')).resolves.toBe(true)
    expect(mockStartBrowserFileDownload).toHaveBeenCalledWith(`${window.location.origin}/travel-games-media/book.pdf`)
  })

  it('opens the site address of the file in the apps', async () => {
    const { startGameFileAction } = require('@/utils/games/gameFileAction')
    mockOpenExternalUrl.mockResolvedValue(true)
    await expect(startGameFileAction('/travel-games-media/book.pdf')).resolves.toBe(true)
    expect(mockOpenExternalUrl).toHaveBeenCalledWith('/travel-games-media/book.pdf', { allowRelative: true, baseUrl: 'https://metravel.by' })
  })
})

describe('viewFocus platform pair (#4274)', () => {
  it('moves the screen-reader focus to the view in the apps and leaves scrolling to the screen', () => {
    const ReactNative = require('react-native')
    const setFocus = jest.spyOn(ReactNative.AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => undefined)
    const findNodeHandle = jest.spyOn(ReactNative, 'findNodeHandle').mockReturnValue(17)
    try {
      const { focusView, revealView } = require('@/utils/viewFocus')
      focusView({ current: {} })
      expect(setFocus).toHaveBeenCalledWith(17)
      focusView({ current: null })
      expect(setFocus).toHaveBeenCalledTimes(1)
      expect(() => revealView({ current: {} }, { block: 'nearest' })).not.toThrow()
    } finally {
      setFocus.mockRestore()
      findNodeHandle.mockRestore()
    }
  })

  it('focuses and scrolls the DOM node on the site', () => {
    const { focusView, revealView } = require('@/utils/viewFocus.web')
    const node = document.createElement('div')
    node.tabIndex = -1
    node.scrollIntoView = jest.fn()
    document.body.appendChild(node)
    try {
      focusView({ current: node }, { preventScroll: true })
      expect(document.activeElement).toBe(node)
      revealView({ current: node }, { block: 'nearest', scrollMarginBottom: '12px' })
      expect(node.style.scrollMarginBottom).toBe('12px')
      expect(node.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
    } finally {
      node.remove()
    }
  })
})
