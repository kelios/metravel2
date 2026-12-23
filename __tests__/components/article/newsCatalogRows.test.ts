import { archivePublicationDate, isArchivedGiveaway } from '@/components/article/articleArchiveStatus'
import { buildNewsCatalogRows, isCompleteNewsCatalog } from '@/components/article/newsCatalogRows'
import type { Article } from '@/types/types'
import { i18n } from '@/i18n'

const article: Article = {
  id: 1, slug: 'rozygrysh-trekh-termosov-1', name: 'Розыгрыш трех термосов.',
  description: 'Акция завершена.', article_type: { id: 1, name: 'Розыгрыш', status: 1, created_at: 0, updated_at: 0 },
  created_at: '2020-11-17T11:14:42Z',
}
const other = { ...article, id: 2, slug: 'other-contest', description: 'Another contest' }
const ready = { currentPage: 0, filtered: false, success: true, fetchedAfterMount: true, placeholder: false, fetching: false, paused: false, online: true }

it('archives only the confirmed exact slug, not an old date, giveaway category, or arbitrary text', () => {
  expect(isArchivedGiveaway(article)).toBe(true)
  expect(isArchivedGiveaway(other)).toBe(false)
  expect(buildNewsCatalogRows({ data: [article, other], total: 2 }, true)).toEqual([
    { kind: 'heading', section: 'announcements', key: 'heading-announcements' },
    { kind: 'article', article: other, key: 'announcement-2' },
    { kind: 'heading', section: 'archive', key: 'heading-archive' },
    { kind: 'article', article, key: 'archive-1' },
  ])
})

it('only confirms absence of current announcements on a complete unfiltered successful non-placeholder page', () => {
  const full = { data: [article], total: 1 }
  const partial = { data: [article], total: 31 }
  expect(isCompleteNewsCatalog(full, ready)).toBe(true)
  expect(isCompleteNewsCatalog(partial, ready)).toBe(false)
  for (const patch of [{ currentPage: 1 }, { filtered: true }, { success: false }, { fetchedAfterMount: false }, { placeholder: true }, { fetching: true }, { paused: true }, { online: false }]) {
    expect(isCompleteNewsCatalog(full, { ...ready, ...patch })).toBe(false)
  }
  expect(isCompleteNewsCatalog({ data: [], total: 0 }, ready)).toBe(false)
  expect(buildNewsCatalogRows(full, true)).toContainEqual({ kind: 'status', complete: true, key: 'announcements-status' })
  expect(buildNewsCatalogRows(partial, false)).toContainEqual({ kind: 'status', complete: false, key: 'announcements-status' })
})

it('displays the authoritative localized created date without substituting update or category dates', async () => {
  const previous = i18n.language
  try {
    await i18n.changeLanguage('pl')
    expect(archivePublicationDate(article)).toMatch(/17.*2020/)
    expect(archivePublicationDate({ created_at: null })).toBeNull()
    expect(archivePublicationDate({ created_at: 'not-a-date' })).toBeNull()
  } finally { await i18n.changeLanguage(previous) }
})

it('does not assert complete absence from a warm cache or duplicate/invalid identity records', () => {
  const full = { data: [article], total: 1 }
  expect(isCompleteNewsCatalog(full, { ...ready, fetchedAfterMount: false })).toBe(false)
  expect(isCompleteNewsCatalog(full, { ...ready, fetchedAfterMount: true, online: false })).toBe(false)
  expect(isCompleteNewsCatalog(full, { ...ready, fetchedAfterMount: true, online: true })).toBe(true)
  expect(isCompleteNewsCatalog({ data: [article, article], total: 2 }, ready)).toBe(false)
  expect(isCompleteNewsCatalog({ data: [article, { ...article, id: 2 }], total: 2 }, ready)).toBe(false)
  expect(isCompleteNewsCatalog({ data: [article, { ...other, id: article.id }], total: 2 }, ready)).toBe(false)
  expect(isCompleteNewsCatalog({ data: [{ ...article, id: undefined }], total: 1 }, ready)).toBe(false)
  expect(isCompleteNewsCatalog({ data: [{ ...article, slug: '' }], total: 1 }, ready)).toBe(false)
  expect(isCompleteNewsCatalog({ data: [article, other], total: 2 }, ready)).toBe(true)
})
