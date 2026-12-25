/** @jest-environment jsdom */
import { bindArticleReadingAnchorInset, READING_ANCHOR_INSET } from '@/components/travel/reading/articleReadingAnchorInset.web'
import { DESIGN_TOKENS } from '@/constants/designSystem'

const gap = DESIGN_TOKENS.spacing.xs
const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 100, width: 100, height, x: 0, y: top, toJSON: () => ({}) }) as DOMRect

describe('article-local sticky reading inset (#4448)', () => {
  const priorUrl = window.location.href
  afterEach(() => {
    document.body.replaceChildren()
    window.history.replaceState({}, '', priorUrl)
    jest.restoreAllMocks()
  })

  function fixture({ base = gap, aligned = true } = {}) {
    document.body.innerHTML = '<div id="owner" style="overflow-y:auto"><div id="description"><div id="toolbar" style="position:sticky;top:8px"></div><article><h2 id="heading">Heading</h2></article></div></div><div id="other"></div>'
    const owner = document.getElementById('owner')!
    const root = document.getElementById('description')!
    const toolbar = document.getElementById('toolbar')!
    const body = root.querySelector('article')!
    const heading = document.getElementById('heading')!
    Object.defineProperties(owner, { scrollHeight: { value: 3000 }, clientHeight: { value: 600 } })
    owner.scrollTop = 500
    let height = 62
    let relativeTop = aligned ? base : 280
    jest.spyOn(owner, 'getBoundingClientRect').mockReturnValue(rect(80, 600))
    jest.spyOn(toolbar, 'getBoundingClientRect').mockImplementation(() => rect(88, height))
    jest.spyOn(heading, 'getBoundingClientRect').mockImplementation(() => rect(80 + relativeTop + (500 - owner.scrollTop), 24))
    const computed = window.getComputedStyle.bind(window)
    jest.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => element === heading
      ? { scrollMarginTop: `${Math.max(base, Number.parseFloat(root.style.getPropertyValue(READING_ANCHOR_INSET)) || 0)}px` } as CSSStyleDeclaration
      : computed(element, pseudo))
    window.history.replaceState({}, '', '#heading')
    return { owner, root, toolbar, body, heading, resize(next: number) { height = next; window.dispatchEvent(new Event('resize')) }, setTop(next: number) { relativeTop = next } }
  }

  it('measures synchronously, corrects only the already-aligned heading and never touches history', () => {
    const { owner, root, toolbar, body, heading, resize } = fixture()
    const before = window.location.href
    const release = bindArticleReadingAnchorInset(root, body, toolbar)
    try {
      expect(root.style.getPropertyValue(READING_ANCHOR_INSET)).toBe(`${8 + 62 + gap}px`)
      expect(document.getElementById('other')!.style.getPropertyValue(READING_ANCHOR_INSET)).toBe('')
      expect(heading.getBoundingClientRect().top - 80).toBe(8 + 62 + gap)
      resize(148)
      expect(root.style.getPropertyValue(READING_ANCHOR_INSET)).toBe(`${8 + 148 + gap}px`)
      expect(heading.getBoundingClientRect().top - 80).toBe(8 + 148 + gap)
      expect(window.location.href).toBe(before)
      expect(owner.scrollTop).toBe(500 - 8 - 148)
    } finally { release() }
    expect(root.style.getPropertyValue(READING_ANCHOR_INSET)).toBe('')
  })

  it('preserves an unaligned Back/user scroll and falls back when hidden', () => {
    const { owner, root, toolbar, body, resize } = fixture({ aligned: false })
    const release = bindArticleReadingAnchorInset(root, body, toolbar)
    try {
      expect(owner.scrollTop).toBe(500)
      toolbar.style.display = 'none'
      resize(0)
      expect(root.style.getPropertyValue(READING_ANCHOR_INSET)).toBe('')
      expect(owner.scrollTop).toBe(500)
    } finally { release() }
    resize(100)
    expect(root.style.getPropertyValue(READING_ANCHOR_INSET)).toBe('')
  })

  it('remeasures sticky top on late quick-jump mount/removal even without a height change', async () => {
    const { owner, root, toolbar, body, heading } = fixture()
    const release = bindArticleReadingAnchorInset(root, body, toolbar)
    try {
      const quick = document.createElement('div')
      toolbar.style.top = '61px' // current computed mobile stacked inset when marker appears
      quick.setAttribute('data-travel-quick-jumps', 'true')
      owner.prepend(quick)
      await Promise.resolve()
      expect(root.style.getPropertyValue(READING_ANCHOR_INSET)).toBe(`${61 + 62 + gap}px`)
      expect(heading.getBoundingClientRect().top - 80).toBe(61 + 62 + gap)
      toolbar.style.top = '8px'
      quick.remove()
      await Promise.resolve()
      expect(root.style.getPropertyValue(READING_ANCHOR_INSET)).toBe(`${8 + 62 + gap}px`)
      // Shrinking a toolbar must not jump the reader.
      expect(heading.getBoundingClientRect().top - 80).toBe(61 + 62 + gap)
    } finally { release() }
  })

  it('takes maximum of the existing mobile inset and never revives old bindings', () => {
    const { owner, root, toolbar, body, heading } = fixture({ base: 100 })
    const older = bindArticleReadingAnchorInset(root, body, toolbar)
    expect(heading.getBoundingClientRect().top - 80).toBe(100)
    expect(owner.scrollTop).toBe(500)
    const newer = bindArticleReadingAnchorInset(root, body, toolbar)
    older()
    expect(root.style.getPropertyValue(READING_ANCHOR_INSET)).toBe(`${8 + 62 + gap}px`)
    newer()
    expect(root.style.getPropertyValue(READING_ANCHOR_INSET)).toBe('')
  })
})
