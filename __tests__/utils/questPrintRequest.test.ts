import { buildPrintableQuestPublicUrl, isQuestPrintRequested } from '@/utils/questPrintRequest'

describe('quest booklet cover link (#3698)', () => {
  it.each(['ru', 'be', 'uk', 'pl', 'en'])('links to the printed %s language', (locale) => {
    const url = new URL(buildPrintableQuestPublicUrl('10', 'warsaw-kids-bazyliszek', locale)!)
    expect(url.pathname).toBe(`${locale === 'ru' ? '' : '/' + locale}/quests/10/warsaw-kids-bazyliszek`)
    expect(url.search).toBe('')
    expect(url.hash).toBe('')
  })

  it('uses the source when content language is unknown', () => {
    const url = new URL(buildPrintableQuestPublicUrl(10, 'warsaw-kids-bazyliszek', 'unknown')!)
    expect(url.pathname).toBe('/quests/10/warsaw-kids-bazyliszek')
    expect(isQuestPrintRequested('1')).toBe(true)
  })
})
