import { normalizeLegacyPdfMediaSource } from '@/services/pdf-export/utils/legacyPdfMediaSource'
import { buildSafeImageUrl } from '@/services/pdf-export/utils/htmlUtils'
import { TravelDataTransformer } from '@/services/pdf-export/TravelDataTransformer'

const transformer = new TravelDataTransformer() as unknown as { buildSafeImageUrl: (url: string) => string }

describe('shared legacy PDF media source (#5098)', () => {
  it.each(['localhost:8080', '127.0.0.1:8080', '10.1.2.3', '192.168.1.4', '172.31.0.1'])('rewrites legacy private IPv4 %s to production without its port, preserving query/hash', host => {
    const normalized = normalizeLegacyPdfMediaSource(`http://${host}/photo.webp?foo=1#anchor`)
    expect(normalized?.url).toBe('https://metravel.by/photo.webp?foo=1#anchor')
    const html = buildSafeImageUrl(`http://${host}/photo.webp?foo=1#anchor`)
    const data = transformer.buildSafeImageUrl(`http://${host}/photo.webp?foo=1#anchor`)
    for (const result of [html, data]) {
      const url = new URL(result!)
      expect(url.hostname).toBe('metravel.by')
      expect(url.port).toBe('')
      expect(url.searchParams.get('foo')).toBe('1')
      expect(url.hash).toBe('#anchor')
    }
  })
  it('uses explicit root origin but keeps simple relative paths on production', () => {
    expect(normalizeLegacyPdfMediaSource('/uploads/photo.jpg', 'https://preview.example:8443')?.url).toBe('https://preview.example:8443/uploads/photo.jpg')
    expect(normalizeLegacyPdfMediaSource('/uploads/photo.jpg', 'http://localhost:3000')?.url).toBe('https://metravel.by/uploads/photo.jpg')
    expect(normalizeLegacyPdfMediaSource('uploads/photo.jpg', 'https://preview.example:8443')?.url).toBe('https://metravel.by/uploads/photo.jpg')
    expect(normalizeLegacyPdfMediaSource('//cdn.metravel.by/photo.jpg')?.url).toBe('https://cdn.metravel.by/photo.jpg')
  })
  it.each(['data:image/png;base64,fixture', 'blob:https://metravel.by/fixture', 'https://external.example/photo.webp?x=1#y', 'http://images.weserv.nl/?url=fixture'])('preserves local resource or unrelated external source as before: %s', value => {
    expect(normalizeLegacyPdfMediaSource(value)?.url).toBe(value)
    expect(buildSafeImageUrl(value)).toBe(value)
    expect(transformer.buildSafeImageUrl(value)).toBe(value)
  })
  it.each(['javascript:alert(1)', 'file:///private/fixture', 'ftp://example.com/image.jpg', 'http:ambiguous', 'http://', 'https://user:password@metravel.by/a', '/\\external.example/a', 'http://169.254.169.254/a', 'http://127.0.0.2/a', 'http://[::1]/a', 'http://printer.local/a'])('rejects unsupported, ambiguous, credentialed or other local network URL %s', value => {
    expect(normalizeLegacyPdfMediaSource(value)).toBeNull()
    expect(buildSafeImageUrl(value)).toBeUndefined()
    expect(transformer.buildSafeImageUrl(value)).toMatch(/^data:image\/svg\+xml/)
  })
})
