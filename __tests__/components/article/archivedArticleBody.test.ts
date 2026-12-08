import { isArchivedGiveaway } from '@/components/article/ArticleArchiveBadge'
import { removeRetiredGiveawayEntry } from '@/components/article/archivedArticleBody'

it('matches only the exact archived article, not the giveaway category or another article', () => {
  expect(isArchivedGiveaway({ slug: 'rozygrysh-trekh-termosov-1' })).toBe(true)
  expect(isArchivedGiveaway({ slug: 'rozygrysh-trekh-termosov-2' })).toBe(false)
  expect(isArchivedGiveaway({})).toBe(false)
})

it('removes just the retired CTA, retaining historical wording, winners and innocent links', () => {
  const opening = '<p>2) Добавляем новое путешествие&nbsp;'
  const rest = '<br></p><p>Акция завершена.</p><p>Спасибо за участие!</p><a href="/travels/winner">Winner</a><a href="https://example.test/travels/create">external archive</a>'
  const old = '<a class="cta" href="https://metravel.by/travels/create"><span>https://metravel.by/travels/create</span></a>'
  expect(removeRetiredGiveawayEntry(opening + old + rest)).toBe(opening + rest)
  expect(removeRetiredGiveawayEntry(rest)).toBe(rest)
})
