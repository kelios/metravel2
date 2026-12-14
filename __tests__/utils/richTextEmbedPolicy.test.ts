/**
 * @jest-environment jsdom
 */

jest.mock('react-native', () => ({ Platform: { OS: 'web' }, Dimensions: { get: () => ({ width: 0 }) } }))

import { toInertHtml } from '@/utils/inertHtml'
import { filterEmbedIframeAllow, normalizeEmbedIframeSrc } from '@/utils/richTextEmbedPolicy'
import { sanitizeRichText } from '@/utils/sanitizeRichText'

describe('richTextEmbedPolicy', () => {
  it('accepts allowlisted hosts over https and upgrades http', () => {
    expect(normalizeEmbedIframeSrc('https://www.youtube.com/embed/abc')).toBe('https://www.youtube.com/embed/abc')
    expect(normalizeEmbedIframeSrc('http://player.vimeo.com/video/1')).toBe('https://player.vimeo.com/video/1')
    expect(normalizeEmbedIframeSrc('//www.youtube-nocookie.com/embed/x')).toBe('https://www.youtube-nocookie.com/embed/x')
  })

  it('limits www.google.com to map embeds', () => {
    expect(normalizeEmbedIframeSrc('https://www.google.com/maps/embed?pb=1')).toBe('https://www.google.com/maps/embed?pb=1')
    expect(normalizeEmbedIframeSrc('https://www.google.com/maps/d/embed?mid=1')).not.toBeNull()
    expect(normalizeEmbedIframeSrc('https://www.google.com/maps?q=Minsk&output=embed')).not.toBeNull()
    expect(normalizeEmbedIframeSrc('https://www.google.com/mapsx/embed')).toBeNull()
    expect(normalizeEmbedIframeSrc('https://www.google.com/search?q=x')).toBeNull()
    expect(normalizeEmbedIframeSrc('https://www.google.com/url?q=https://evil.example')).toBeNull()
  })

  it('rejects other schemes, hosts, credentials and relative paths', () => {
    for (const src of [
      'javascript:alert(1)',
      'data:text/html,<script>1</script>',
      'ftp://www.youtube.com/embed/x',
      'https://evilyoutube.com/embed/x',
      'https://youtube.com.evil.example/embed/x',
      'https://user:pass@www.youtube.com/embed/x',
      '/api/travels/',
      '',
    ]) {
      expect(normalizeEmbedIframeSrc(src)).toBeNull()
    }
  })

  it('keeps only player features in allow and drops origin lists', () => {
    expect(filterEmbedIframeAllow("camera *; microphone; geolocation; display-capture; autoplay 'src'; fullscreen")).toBe(
      'autoplay; fullscreen',
    )
    expect(filterEmbedIframeAllow('camera; microphone')).toBeNull()
    expect(filterEmbedIframeAllow(undefined)).toBeNull()
  })

  it('sanitizeRichText ignores an author allow that delegates device access', () => {
    const html = sanitizeRichText(
      '<iframe src="http://www.youtube.com/embed/abc" allow="camera; microphone; geolocation; autoplay"></iframe>',
    )
    expect(html).toContain('src="https://www.youtube.com/embed/abc"')
    expect(html).toContain('allow="autoplay"')
    expect(html).not.toMatch(/camera|microphone|geolocation/)
  })

  it('sanitizeRichText drops non-map google iframes', () => {
    expect(sanitizeRichText('<iframe src="https://www.google.com/search?q=x"></iframe>')).not.toContain('<iframe')
  })

  it('toInertHtml filters allow and normalizes src of server-sanitized iframes', () => {
    expect(
      toInertHtml('<iframe src="http://www.youtube.com/embed/x?a=1&amp;b=2" allow="camera *; autoplay" allowfullscreen></iframe>'),
    ).toBe('<iframe src="https://www.youtube.com/embed/x?a=1&amp;b=2" allow="autoplay" allowfullscreen></iframe>')
    expect(toInertHtml('<iframe src="https://www.youtube.com/embed/x" allow="camera; microphone"></iframe>')).toBe(
      '<iframe src="https://www.youtube.com/embed/x"></iframe>',
    )
    expect(toInertHtml('<iframe src="https://www.google.com/search?q=1"></iframe><p>ok</p>')).toBe('<p>ok</p>')
  })
})
