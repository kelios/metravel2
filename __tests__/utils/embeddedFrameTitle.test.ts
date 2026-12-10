import { ensureEmbeddedFrameTitles } from '@/utils/embeddedFrameTitle'

describe('ensureEmbeddedFrameTitles', () => {
  it('adds a platform title to an iframe that has none', () => {
    const html = '<p><iframe src="https://www.instagram.com/p/CC5ZYE6BhD-/embed/captioned/" height="640"></iframe></p>'
    const titled = ensureEmbeddedFrameTitles(html)
    expect(titled).toContain('title="Instagram post"')
    expect(titled).toContain('src="https://www.instagram.com/p/CC5ZYE6BhD-/embed/captioned/"')
  })

  it('keeps an author-supplied title', () => {
    const html = '<iframe src="https://player.vimeo.com/video/123" title="Ролик о роднике"></iframe>'
    expect(ensureEmbeddedFrameTitles(html)).toBe(html)
  })

  it('names a bare video embed from its host', () => {
    expect(ensureEmbeddedFrameTitles('<iframe src="https://player.vimeo.com/video/123"></iframe>')).toContain('title="Видео Vimeo"')
    expect(ensureEmbeddedFrameTitles('<iframe src="https://www.youtube.com/embed/abc"></iframe>')).toContain('title="YouTube video"')
  })
})
