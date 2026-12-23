import { isFirstPartyPrintMediaHost } from '@/utils/printMediaHost'
import { buildPrintImageUrl } from '@/utils/printImageUrl'
import { buildSafeImageUrl } from '@/services/pdf-export/utils/htmlUtils'

it('keeps canonical media hosts exact and API HTTPS compatibility out of implicit print resize', () => {
  expect(isFirstPartyPrintMediaHost('metravel.by')).toBe(true)
  expect(isFirstPartyPrintMediaHost('CDN.METRAVEL.BY')).toBe(true)
  expect(isFirstPartyPrintMediaHost('api.metravel.by')).toBe(false)
  expect(isFirstPartyPrintMediaHost('api.metravel.by', undefined, { allowLegacyPdfApi: true })).toBe(true)
  expect(buildPrintImageUrl('http://api.metravel.by/photo.jpg', 2500)).toBe('http://api.metravel.by/photo.jpg')
  expect(buildSafeImageUrl('http://api.metravel.by/photo.jpg')).toBe('https://api.metravel.by/photo.jpg')
  for (const host of ['metravel.by.evil.example', 'evilmetravel.by', 'unapproved.metravel.by', 'metravel.by.']) expect(isFirstPartyPrintMediaHost(host)).toBe(false)
})
it('development and configured hosts require exact host:port, not wildcard or unverified origin', () => {
  const options = { developmentOrigin: 'http://localhost:8000' }
  expect(isFirstPartyPrintMediaHost('localhost', 'localhost:8000', options)).toBe(true)
  expect(isFirstPartyPrintMediaHost('localhost', 'localhost:8001', options)).toBe(false)
  expect(isFirstPartyPrintMediaHost('localhost', 'localhost:8000', { developmentOrigin: 'ftp://localhost:8000' })).toBe(false)
  expect(isFirstPartyPrintMediaHost('localhost', 'localhost:8000', { developmentOrigin: 'https://user@localhost:8000' })).toBe(false)
  expect(isFirstPartyPrintMediaHost('localhost', 'localhost:8000', { configuredHostPort: 'localhost:8000' })).toBe(true)
  expect(isFirstPartyPrintMediaHost('localhost', 'localhost:8001', { configuredHostPort: 'localhost:8000' })).toBe(false)
  expect(buildPrintImageUrl('ftp://metravel.by/photo.jpg', 2500)).toBe('ftp://metravel.by/photo.jpg')
})
