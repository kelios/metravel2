import { ADVENT_CARD_HEIGHT, ADVENT_CARD_WIDTH } from '@/utils/advent/adventShareImage'
import {
  GAME_CARD_HEIGHT,
  GAME_CARD_WIDTH,
  loadGameCardRenderer,
  renderGameResultCard,
  shareGameResult,
} from '@/utils/games/gameResultShare.web'
import { loadGameCardRenderer as loadOnNative, renderGameResultCard as renderOnNative } from '@/utils/games/gameResultShare'
import { shareOrCopy } from '@/utils/shareOrCopy'

jest.mock('@/utils/shareOrCopy', () => ({ shareOrCopy: jest.fn() }))

const shareOrCopyMock = shareOrCopy as jest.MockedFunction<typeof shareOrCopy>
const request = { title: 'Польша', text: 'Мой результат 7/10', url: 'https://metravel.by/games/quiz-poland', filename: 'metravel-quiz-poland.png' }
const spec = { eyebrow: 'Игры в дорогу', title: 'Польша', stats: [{ value: '7/10', label: 'верных ответов' }], footer: 'metravel.by/games/quiz-poland' }

function stubNavigator(value: Partial<Navigator>) {
  Object.defineProperty(window.navigator, 'share', { configurable: true, value: value.share })
  Object.defineProperty(window.navigator, 'canShare', { configurable: true, value: value.canShare })
}

afterEach(() => {
  stubNavigator({})
  shareOrCopyMock.mockReset()
})

describe('game result card', () => {
  it('draws the stamp tile on the same canvas size as the advent card renderer', () => {
    expect([GAME_CARD_WIDTH, GAME_CARD_HEIGHT]).toEqual([ADVENT_CARD_WIDTH, ADVENT_CARD_HEIGHT])
  })

  it('takes the renderer from the advent share chunk on the site and has none in the apps', async () => {
    await expect(loadGameCardRenderer()).resolves.toEqual(expect.any(Function))
    await expect(loadOnNative()).resolves.toBeNull()
  })

  it('renders only when both the renderer and the background are ready', () => {
    const png = new Blob(['png'], { type: 'image/png' })
    const render = jest.fn(() => png)
    const artwork = document.createElement('img')

    expect(renderGameResultCard(render, spec, artwork)).toBe(png)
    expect(render).toHaveBeenCalledWith(spec, artwork)
    expect(renderGameResultCard(null, spec, artwork)).toBeNull()
    expect(renderGameResultCard(render, spec, null)).toBeNull()
    expect(renderOnNative(render, spec, artwork)).toBeNull()
  })
})

describe('sharing a game result on the site', () => {
  it('shares the picture with the text and the link where the browser accepts files', async () => {
    const share = jest.fn().mockResolvedValue(undefined)
    stubNavigator({ share, canShare: () => true })

    await expect(shareGameResult({ ...request, image: new Blob(['png']) })).resolves.toBe('shared')

    const shared = share.mock.calls[0][0]
    expect(shared.text).toBe('Мой результат 7/10\nhttps://metravel.by/games/quiz-poland')
    expect(shared.files).toHaveLength(1)
    expect(shared.files[0].name).toBe('metravel-quiz-poland.png')
    expect(shareOrCopyMock).not.toHaveBeenCalled()
  })

  it('treats a closed share sheet as a dismissal, not as a failure', async () => {
    const share = jest.fn().mockRejectedValue(Object.assign(new Error('closed'), { name: 'AbortError' }))
    stubNavigator({ share, canShare: () => true })

    await expect(shareGameResult({ ...request, image: new Blob(['png']) })).resolves.toBe('dismissed')
    expect(shareOrCopyMock).not.toHaveBeenCalled()
  })

  it('falls back to the link or the clipboard without a picture or without file sharing', async () => {
    shareOrCopyMock.mockResolvedValue('copied')
    stubNavigator({ share: jest.fn(), canShare: () => false })

    await expect(shareGameResult({ ...request, image: new Blob(['png']) })).resolves.toBe('copied')
    await expect(shareGameResult({ ...request, image: null })).resolves.toBe('copied')

    expect(shareOrCopyMock).toHaveBeenCalledTimes(2)
    expect(shareOrCopyMock.mock.calls[0][0].copyText).toBe('Мой результат 7/10\nhttps://metravel.by/games/quiz-poland')
  })

  it('reports a failure when neither sharing nor copying is available', async () => {
    shareOrCopyMock.mockResolvedValue('unavailable')

    await expect(shareGameResult({ ...request, image: null })).resolves.toBe('failed')
  })
})
