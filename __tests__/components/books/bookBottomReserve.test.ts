import { booksCss, editionCss } from '@/components/books/booksStyles.web'
import { webBottomChromeInset } from '@/components/layout/bottomChromeInset'

it('keeps book actions and preview focus above the shared bottom extent (#5457)', () => {
  expect(editionCss).toContain(`.rbe-sticky{position:sticky;bottom:${webBottomChromeInset()};`)
  expect(editionCss).toContain(`.rbe{padding-bottom:${webBottomChromeInset(72)}}`)
  expect(editionCss).toContain(`:has(.rbe-sticky){scroll-padding-bottom:${webBottomChromeInset(88)}}`)
  expect(booksCss).toContain(`[data-testid="ready-books-scroll"]:has(.ready-books-preview){scroll-padding-bottom:${webBottomChromeInset()}}`)
})
