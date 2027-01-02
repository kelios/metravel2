import type { Page } from '@playwright/test'
import {test,expect} from './fixtures'
import {FALLBACK_TRAVEL_SLUG,mockFallbackTravelDetails,preacceptCookies} from './helpers/navigation'
import { viewportProfile } from './helpers/mobileProfile'

// Hydration exposes the skip link before the lazy catalogue replaces its skeleton.
// Exercise one Tab on the loaded page. The no-JS Home checks stay independent.
const catalogSearch = (page: Page) => page.locator('[data-screen-boundary="active"]')
  .getByTestId('travel-catalog-search-header').getByRole('searchbox').filter({ visible: true }).first()

test.use({storageState:{cookies:[],origins:[]}})
for(const width of [390,1440]){
  test.describe(`guest accessibility at ${width}px`,()=>{
    const mobile=width===390
    test.use(viewportProfile({width,height:mobile?844:900},mobile))
    test.beforeEach(async({page})=>{
      await preacceptCookies(page)
      await page.addInitScript(()=>{
        if(window.top===window) localStorage.setItem('@metravel/locale-preference:v1',JSON.stringify({version:1,mode:'explicit',locale:'ru'}))
      })
    })
    test('@smoke the shared HTTP 404 offers three catalogue links and a working keyboard exit (#3893)', async ({ page }) => {
      const missingPath = '/ux-audit-page-not-found-check'
      const hydrationFailures: string[] = []
      const trackHydrationFailure = (message: string) => {
        if (/Minified React error #418|Hydration failed|while hydrating/i.test(message)) {
          hydrationFailures.push(message)
        }
      }
      page.on('pageerror', error => trackHydrationFailure(error.message))
      page.on('console', message => {
        if (message.type() === 'error') trackHydrationFailure(message.text())
      })
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/)
      const response = await page.goto(missingPath, { waitUntil: 'domcontentloaded' })
      expect(response?.status()).toBe(404)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i)
      const content = page.getByTestId('static-not-found')
      await expect(content.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeVisible()
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      const navigation = content.getByRole('navigation', { name: 'Навигация' })
      await expect(navigation).toHaveCount(1)
      const links = navigation.getByRole('link')
      await expect(links).toHaveCount(3)
      for (const [index, path] of ['/search', '/quests', '/books'].entries()) {
        await expect(links.nth(index)).toHaveAttribute('href', path)
      }
      await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/)
      expect(hydrationFailures).toEqual([])
      await links.first().focus()
      await page.keyboard.press('Tab')
      await expect(links.nth(1)).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(links.nth(2)).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Shift+Tab')
      await expect(links.first()).toBeFocused()
      const [searchDocument] = await Promise.all([
        page.waitForResponse(response => response.request().isNavigationRequest()
          && response.request().frame() === page.mainFrame()
          && new URL(response.url()).pathname === '/search'),
        page.keyboard.press('Enter'),
      ])
      expect(searchDocument.status()).toBe(200)
      await expect(page).toHaveURL(url => url.pathname === '/search')
      expect((await page.reload({ waitUntil: 'domcontentloaded' }))?.status()).toBe(200)
      const restoredDocument = await page.goBack({ waitUntil: 'domcontentloaded' })
      if (restoredDocument) expect(restoredDocument.status()).toBe(404)
      await expect(page).toHaveURL(url => url.pathname === missingPath)
      await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/)
      await expect(content.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeVisible()
      await expect(links).toHaveCount(3)
      expect(hydrationFailures).toEqual([])
    })

    test('@smoke exposes one main and named primary navigation on the public catalogues (#3908)', async ({ page }) => {
      for (const [pathname, skipTarget] of [
        ['/', '#route-main-content'],
        ['/search', '#route-main-content'],
        ['/travelsby', '#route-main-content'],
      ]) {
        const response = await page.goto(pathname, { waitUntil: 'domcontentloaded' })
        expect(response?.status()).toBe(200)
        const main = page.getByRole('main')
        await expect(main).toHaveCount(1)
        await expect(main).toHaveAttribute('data-screen-boundary', 'active')

        const primary = mobile
          ? page.getByTestId('web-mobile-dock-shell').and(page.getByRole('navigation', { name: 'Навигация', exact: true }))
          : page.getByTestId('main-header').getByRole('navigation', { name: 'Навигация', exact: true })
        await expect(primary).toBeVisible()
        await expect(primary.locator('a[href]').first()).toBeVisible()

        // On client-rendered catalogues #root stays visibility:hidden until the
        // RNW styles land and the app hydrates; focus() on a hidden skip link
        // is a silent no-op.
        await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/)
        if (pathname !== '/') await expect(catalogSearch(page)).toBeVisible()
        const skip = page.locator(`a[href="${skipTarget}"]`)
        await skip.focus()
        await expect(skip).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(page.locator(skipTarget)).toBeFocused()
        await page.keyboard.press('Tab')
        await expect.poll(() => main.evaluate((element, targetId) => {
          const item = document.activeElement
          if (element.contains(item) && item?.id !== targetId) return 'in content'
          return item && [item.tagName, item.id, item.getAttribute('data-testid')]
        }, skipTarget.slice(1)), { message: 'Tab after content skip on ' + pathname })
          .toBe('in content')
      }
    })

    test('@smoke visits content below the header on Home, search, Back and a long article (#3635)',async({page})=>{
      const main=page.locator('#route-main-content')
      const skip=page.locator('a[href="#route-main-content"]')
      const skipNav=page.locator('a[href="#main-navigation"]')
      const nextIsRouteControl=async()=>{
        await expect(main).toBeFocused()
        await expect(main).toHaveCount(1)
        await expect(page.locator('#main-content #route-main-content')).toHaveCount(1)
        await page.keyboard.press('Tab')
        await expect.poll(()=>page.evaluate(()=>{
          const item=document.activeElement
          const marker=document.getElementById('route-main-content')
          const boundary=marker?.closest('[data-screen-boundary="active"]')
          const inContent = Boolean(item&&marker&&boundary?.contains(item)
            && item!==marker && !item.closest('[inert], [aria-hidden="true"], [data-testid="main-header"]')
            && (marker.compareDocumentPosition(item)&Node.DOCUMENT_POSITION_FOLLOWING))
          return inContent ? 'in content' : item && [item.tagName, item.id, item.getAttribute('data-testid')]
        }), { message: 'Tab after content skip on ' + new URL(page.url()).pathname })
          .toBe('in content')
      }
      const useContentSkip=async()=>{
        const previous=page.url()
        await skip.focus()
        await page.keyboard.press('Enter')
        await nextIsRouteControl()
        expect(page.url()).toBe(previous)
      }
      await page.goto('/',{waitUntil:'domcontentloaded'})
      await expect(skip).toHaveCount(1)
      await page.keyboard.press('Tab')
      await expect(skip).toBeFocused()
      await page.keyboard.press('Enter')
      await nextIsRouteControl()

      await skipNav.focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('#main-navigation')).toBeFocused()

      // Normal SPA navigation retains visited screens but only the focused
      // screen may expose the public skip target.
      const catalog=page.getByTestId('home-hero-cta-row').getByRole('button',{name:'Смотреть маршруты',exact:true})
      if(mobile) await catalog.tap()
      else await catalog.click()
      await expect(page).toHaveURL(/\/search(?:[?#]|$)/)
      await useContentSkip()
      await expect(page.locator('[data-screen-boundary="active"]').getByRole('searchbox').filter({visible:true}).first()).toBeFocused()
      await page.goBack()
      await expect(page).toHaveURL(url=>url.pathname==='/')
      await useContentSkip()
      await expect(page.locator('#home-skip-cta')).toBeHidden()
      await expect.poll(()=>page.evaluate(()=>document.activeElement?.id)).not.toBe('home-skip-cta')

      await mockFallbackTravelDetails(page,{description:'<p>Длинный текст маршрута. '.repeat(800)+'</p>'})
      await page.goto(`/travels/${FALLBACK_TRAVEL_SLUG}`,{waitUntil:'domcontentloaded'})
      const articleMain = page.getByRole('main')
      await expect(articleMain).toHaveCount(1)
      await expect(articleMain).toHaveAttribute('id', 'travel-main-content')
      // The landmark also wraps the loading skeleton, before article controls exist.
      await expect(page.locator('#root')).toHaveAttribute('data-travel-details-ready', 'true')
      await expect(articleMain.getByTestId('travel-details-title')).toBeVisible()
      await useContentSkip()
    })

    for(const withServerHero of [false,true]) {
      test(`@smoke reaches and opens routes before Home hydrates with ${withServerHero?'server-rendered controls':'no hero'} (#3635)`,async({browser,baseURL})=>{
        const raw=await browser.newContext({baseURL,...viewportProfile({width,height:844},mobile),javaScriptEnabled:false})
        try {
          if(withServerHero) {
            // E2E's static export has no hero; production SSR can render
            // its JS-backed controls before they can respond to Enter.
            await raw.route(url=>url.pathname==='/',async route=>{
              const response=await route.fetch()
              const html=await response.text()
              const fallback=/(<a [^>]*id="home-skip-cta"[^>]*>.*?<\/a>)/
              if(!fallback.test(html)) throw new Error('Expected the Home server fallback to be in the response')
              const hero='<div data-testid="home-hero-cta-row"><button type="button">Hero without handlers</button></div>'
              const body=html.includes('data-testid="home-hero-cta-row"')?html:html.replace(fallback,'$1'+hero)
              await route.fulfill({status:response.status(),contentType:'text/html; charset=utf-8',body})
            })
          }
          const page=await raw.newPage()
          await page.goto('/',{waitUntil:'domcontentloaded'})
          const skip=page.locator('a[href="#route-main-content"]')
          const marker=page.locator('#route-main-content')
          const fallback=page.locator('#home-skip-cta')
          await expect(page.getByTestId('home-hero-cta-row')).toHaveCount(withServerHero?1:0)
          await expect(page.locator('html')).not.toHaveClass(/\bapp-hydrated\b/)
          await expect(fallback).toHaveCSS('clip-path','inset(50%)')
          await skip.focus()
          await page.keyboard.press('Enter')
          await expect(marker).toBeFocused()
          await page.keyboard.press('Tab')
          await expect(fallback).toBeFocused()
          await expect(fallback).toHaveAccessibleName('Смотреть маршруты')
          await expect(fallback).toHaveCSS('clip-path','none')
          await page.keyboard.press('Enter')
          await expect(page).toHaveURL(url=>url.pathname==='/search')
        } finally { await raw.close() }
      })
    }

    test('@smoke keeps structural main on raw and hydrated auth (#3635)',async({browser,page,baseURL})=>{
      const raw=await browser.newContext({baseURL,...viewportProfile({width,height:844},mobile),javaScriptEnabled:false})
      try {
        const serverPage=await raw.newPage()
        const response=await serverPage.goto('/login',{waitUntil:'domcontentloaded'})
        expect(response?.status()).toBe(200)
        await expect(serverPage.locator('#main-content')).toHaveCount(1)
        await expect(serverPage.locator('#main-content input')).not.toHaveCount(0)
        await expect(serverPage.locator('#route-main-content')).toHaveCount(0)
        await expect(serverPage.locator('a[href="#main-content"]')).toHaveCount(1)
      } finally { await raw.close() }
      await page.goto('/login',{waitUntil:'domcontentloaded'})
      // До `rnw-styles-ready` весь #root скрыт (`visibility:hidden` в +html), ссылка
      // пропуска не принимает фокус и Enter уходит в body. Тест — про гидратированный вход.
      await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/)
      await expect(page.locator('#main-content')).toHaveCount(1)
      await expect(page.locator('#route-main-content')).toHaveCount(0)
      const skip=page.locator('a[href="#main-content"]')
      await skip.focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('#main-content')).toBeFocused()
    })

  })
}
