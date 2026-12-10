import {test,expect} from './fixtures'
import {FALLBACK_TRAVEL_SLUG,mockFallbackTravelDetails,preacceptCookies} from './helpers/navigation'
import {AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1} from '../components/travel/details/travelAuthoredLocale'
import { viewportProfile } from './helpers/mobileProfile'
import { waitForMoreSheetController } from './helpers/chrome'

const [declaration]=AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1
const title='Проверенная авторская статья'
const body='Русский текст статьи из проверенной редакции.'
const catalog='/search?countries=25&search=Krak%C3%B3w'
const fixture={
  id:declaration.id,
  slug:declaration.slug,
  url:`/travels/${declaration.slug}`,
  name:title,
  description:`<p>${body}</p><p><img src="https://example.com/qa-3644.jpg" width="800" height="450" alt="Авторский снимок"></p>`,
  content_updated_at:declaration.contentUpdatedAt,
}
const path=`/travels/${FALLBACK_TRAVEL_SLUG}?returnTo=${encodeURIComponent(catalog)}`

test.use({storageState:{cookies:[],origins:[]}})
for(const width of [390,1440]){
  test.describe(`authored language at ${width}px`,()=>{
    test.use(viewportProfile({width,height:width===390?844:900},width===390))
    test('@smoke keeps the Russian authored language across PL/EN/RU and the filtered return link (#3644)',async({page})=>{
      await preacceptCookies(page)
      await page.addInitScript(()=>{ if(window.top===window) localStorage.setItem('@metravel/locale-preference:v1',JSON.stringify({version:1,mode:'explicit',locale:'pl'})) })
      await mockFallbackTravelDetails(page,fixture)
      await page.goto(path,{waitUntil:'domcontentloaded'})
      const heading=page.getByRole('heading',{level:1,name:title,exact:true})
      const paragraph=page.getByText(body,{exact:true})
      const notice=page.getByTestId('travel-content-locale-notice')
      const image=page.locator('.travel-rich-text img[alt="Авторский снимок"]')
      const imageControl=page.locator('.travel-rich-text .rich-image-keyboard-control')
      const gallery=page.getByTestId('travel-fullscreen-gallery')
      const catalogLink=page.getByTestId('catalog-results-link')
      const assertLocale=async (locale:string,catalogName:string)=>{
        await expect(page.locator('html')).toHaveAttribute('lang',locale)
        await expect(heading).toHaveAttribute('lang','ru')
        await paragraph.scrollIntoViewIfNeeded()
        await expect.poll(()=>paragraph.evaluate(node=>node.closest('[lang]')?.getAttribute('lang'))).toBe('ru')
        await expect(catalogLink).toHaveAccessibleName(catalogName)
        await expect(imageControl).toHaveCount(1)
        await expect(imageControl).toHaveAttribute('lang',locale)
        await expect(image).not.toHaveAttribute('role','button')
        await expect.poll(()=>image.evaluate(node=>node.closest('[lang]')?.getAttribute('lang'))).toBe('ru')
        const href=await catalogLink.getAttribute('href')
        expect(href).toBeTruthy()
        const result=new URL(href!,page.url())
        expect(result.pathname).toBe('/search')
        expect(result.searchParams.get('countries')).toBe('25')
        expect(result.searchParams.get('search')).toBe('Kraków')
        await expect.poll(()=>catalogLink.evaluate(node=>node.closest('[lang]')?.getAttribute('lang'))).toBe(locale)
      }
      const setLocale=async(locale:'en'|'ru')=>{
        if(width===390){
          // До ленивого контроллера листа «Ещё» док по контракту ведёт на /more (#2779, #3844).
          await waitForMoreSheetController(page)
          await page.getByTestId('footer-item-more').tap()
          await page.getByTestId('footer-more-sheet').getByRole('button',{name:/^(Język interfejsu|Interface language)$/}).tap()
          await page.getByTestId(`more-language-option-${locale}`).tap()
          await expect(page.getByTestId('footer-more-sheet')).toBeHidden()
        }else{
          await page.getByTestId('header-language-switcher').click()
          await page.getByTestId(`header-language-option-${locale}`).click()
        }
      }
      await assertLocale('pl','Do wyników')
      await expect(notice).toContainText('Język artykułu:')
      await setLocale('en')
      await assertLocale('en','Back to results')
      await expect(notice).toHaveText('Article language: Russian.')
      await expect(imageControl).toHaveAccessibleName('Open image: Route image 1')
      if(width===390){
        await image.evaluate(e=>e.scrollIntoView({block:'center'}))
        await image.tap()
        await expect(gallery).toBeVisible()
        await gallery.getByRole('button',{name:/close gallery/i}).tap()
      }else{
        for(const key of ['Enter','Space']){
          await imageControl.focus()
          await page.keyboard.press('Tab')
          await page.keyboard.press('Shift+Tab')
          await expect(imageControl).toBeFocused()
          await expect(imageControl).toHaveCSS('outline-width','3px')
          await page.keyboard.press(key)
          await expect(gallery).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(gallery).toBeHidden()
          await expect(imageControl).toBeFocused()
        }
      }
      await setLocale('ru')
      await expect(page.locator('html')).toHaveAttribute('lang','ru')
      await expect(heading).toHaveAttribute('lang','ru')
      await expect(notice).toHaveCount(0)
    })
  })
}
test('@smoke leaves an unreviewed revision neutral without labelling a whole catalogue (#3644)',async({page})=>{
  await preacceptCookies(page)
  await page.addInitScript(()=>{ if(window.top===window) localStorage.setItem('@metravel/locale-preference:v1',JSON.stringify({version:1,mode:'explicit',locale:'en'})) })
  const changedFixture={...fixture,content_updated_at:'2026-12-04T19:41:22.694491Z'}
  await mockFallbackTravelDetails(page,changedFixture)
  await page.goto(path,{waitUntil:'domcontentloaded'})
  const heading=page.getByRole('heading',{level:1,name:title,exact:true})
  await expect(heading).toBeVisible()
  expect(await heading.getAttribute('lang')).toBeNull()
  const paragraph=page.getByText(body,{exact:true})
  await paragraph.scrollIntoViewIfNeeded()
  await expect.poll(()=>paragraph.evaluate(node=>node.closest('[lang]')?.tagName)).toBe('HTML')
  await expect(page.getByTestId('travel-content-locale-notice')).toHaveCount(0)
})
