import { CITY_NAV_IDS, splitTravelArticleAnswer } from '@/components/travel/details/travelArticleAnswerMarkup'

const splitArticleCityNavigation = (html: string, id: number) => {
 const result = splitTravelArticleAnswer(html,id)
 return result?.answer.kind === 'city-navigation' ? { navigation: result.answer, body: result.body } : null
}
import { guardServerSafeHtml } from '@/utils/serverSafeHtml'

const nav = '<div class="travel-article-answer"><p>Выбрать город</p><p>Проверено 17 декабря 2026.</p><ul>' + CITY_NAV_IDS.map(id=>`<li><a href="#${id}">${id}</a></li>`).join('') + '</ul></div>'
const original = '<div class="travel-article-answer"><table><tbody><tr><th>One</th><td>A</td></tr><tr><th>Two</th><td>B</td></tr></tbody></table></div>' + CITY_NAV_IDS.map(id=>`<h3 id="${id}">${id}</h3>`).join('')
it('only authored article 816 with all seven unique heading targets enables city navigation and retains the facts',()=>{
 const source = guardServerSafeHtml(nav+original)
 const result = splitArticleCityNavigation(source,816)
 expect(result?.navigation.choices.map(x=>x.id)).toEqual(CITY_NAV_IDS)
 expect(result?.body).toBe(guardServerSafeHtml(original))
 expect(splitTravelArticleAnswer(result!.body)?.answer.kind).toBe('facts')
 expect(splitArticleCityNavigation(source,817)).toBeNull()
 expect(splitArticleCityNavigation(original,816)).toBeNull()
})
it.each([
 nav.replace('#wroclaw-2026','#bad'),
 nav.replace('Проверено 17 декабря 2026.',''),
 nav.replace('Выбрать город',''),
 nav+ '<h2 id="wroclaw-2026">duplicate</h2>',
])('rejects invalid authored menu %s', invalid=>expect(splitArticleCityNavigation(invalid+original,816)).toBeNull())

it('keeps revised authored heading and date verbatim, not a hardcoded UI label', () => {
 const revised = nav.replace('Выбрать город','Города ярмарок').replace('Проверено 17 декабря 2026.','Проверено 28 декабря 2026.')
 expect(splitArticleCityNavigation(revised+original,816)?.navigation).toMatchObject({heading:'Города ярмарок',note:'Проверено 28 декабря 2026.'})
})
