const mockDownload = jest.fn()
const mockShare = jest.fn()
const mockDelete = jest.fn()
const mockPrint = jest.fn()
let mockPrinting = true
jest.mock('@/utils/fileTransfer', () => ({
  deleteAsync: (...args: unknown[]) => mockDelete(...args),
  downloadAsync: (...args: unknown[]) => mockDownload(...args),
  isShareAvailable: () => Promise.resolve(true),
  resolveCacheDirectory: () => 'file:///cache/',
  shareAsync: (...args: unknown[]) => mockShare(...args),
}))
jest.mock('@/utils/printAvailability', () => ({ isPrintAvailable: () => mockPrinting }))
jest.mock('expo-print', () => ({ printAsync: (...args: unknown[]) => mockPrint(...args) }))
const mockStartBrowserFileDownload = jest.fn()
jest.mock('@/utils/externalLinks', () => ({
  startBrowserFileDownload: (url: string) => mockStartBrowserFileDownload(url),
}))

describe('gameFileAction platform pair (#4274)', () => {
  it('downloads in the tab on the site with the site origin', async () => {
    const { startGameFileAction } = require('@/utils/games/gameFileAction.web')
    mockStartBrowserFileDownload.mockReturnValue(true)
    await expect(startGameFileAction('/travel-games-media/book.pdf')).resolves.toBe(true)
    expect(mockStartBrowserFileDownload).toHaveBeenCalledWith(`${window.location.origin}/travel-games-media/book.pdf`)
  })

  const file = 'file:///cache/book.pdf'
  const path = '/travel-games-media/revision/book.pdf'

  beforeEach(() => {
    mockDownload.mockReset().mockResolvedValue({ uri: file, status: 200 })
    mockShare.mockReset().mockResolvedValue(undefined)
    mockDelete.mockReset().mockResolvedValue(undefined)
    mockPrint.mockReset().mockResolvedValue(undefined)
    mockPrinting = true
  })

  it('downloads the approved game media and opens the native PDF share sheet (#4276)', async () => {
    const { startGameFileAction } = require('@/utils/games/gameFileAction.native')
    await expect(startGameFileAction(path)).resolves.toBe(true)
    expect(mockDownload).toHaveBeenCalledWith(`https://metravel.by${path}`, expect.stringMatching(/^file:\/\/\/cache\/.*-book\.pdf$/))
    expect(mockShare).toHaveBeenCalledWith(file, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' })
  })

  it('offers printing only when the native print module exists (#4276)', async () => {
    const { isGameFilePrintAvailable, startGamePrintAction } = require('@/utils/games/gameFileAction.native')
    expect(isGameFilePrintAvailable()).toBe(true)
    await expect(startGamePrintAction(path)).resolves.toBe(true)
    expect(mockPrint).toHaveBeenCalledWith({ uri: file })
    mockPrinting = false
    mockDownload.mockClear()
    expect(isGameFilePrintAvailable()).toBe(false)
    await expect(startGamePrintAction(path)).resolves.toBe(false)
    expect(mockDownload).not.toHaveBeenCalled()
  })

  it('blocks untrusted links and never shares an error response as a file (#4276)', async () => {
    const { startGameFileAction } = require('@/utils/games/gameFileAction.native')
    await expect(startGameFileAction('https://example.test' + path)).resolves.toBe(false)
    await expect(startGameFileAction(path + '?unexpected=1')).resolves.toBe(false)
    expect(mockDownload).not.toHaveBeenCalled()
    mockDownload.mockResolvedValue({ uri: file, status: 404 })
    await expect(startGameFileAction(path)).resolves.toBe(false)
    expect(mockShare).not.toHaveBeenCalled()
    expect(mockDelete).toHaveBeenCalledWith(expect.stringMatching(/book\.pdf$/), { idempotent: true })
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
