import {test,expect} from './fixtures'
import {preacceptCookies} from "./helpers/navigation"
import { viewportProfile } from './helpers/mobileProfile'

test.use({storageState:{cookies:[],origins:[]}})

for (const { width, locale, analytics } of [
  { width: 320, locale: 'pl', analytics: false },
  { width: 360, locale: 'uk', analytics: false },
  { width: 390, locale: 'ru', analytics: true },
]) {
  test.describe(`mobile map consent at ${width}px`, () => {
    test.use(viewportProfile({ width, height: 844 }, true))

    test('keeps the choice accessible and shows the map tip after the decision (#3894)', async ({ page }) => {
      await page.addInitScript((value) => {
        if (window.top === window) {
          localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
            version: 1, mode: 'explicit', locale: value,
          }))
        }
      }, locale)
      await page.goto('/map', { waitUntil: 'domcontentloaded' })
      const notice = page.getByTestId('consent-banner')
      const tip = page.getByTestId('onboarding-card')
      const accept = notice.getByTestId('consent-accept')
      const decline = notice.getByTestId('consent-decline')
      const dock = page.getByTestId('footer-dock-wrapper')
      await expect(notice).toBeVisible()
      await expect(tip).toBeHidden()
      await expect(notice.locator('a[href="/cookies"]')).toBeVisible()
      const [bannerBox, dockBox, acceptBox, declineBox] = await Promise.all([
        notice.boundingBox(), dock.boundingBox(), accept.boundingBox(), decline.boundingBox(),
      ])
      const settings = await notice.locator('a[href="/cookies"]').boundingBox()
      expect(bannerBox!.height).toBeLessThan(81)
      expect(settings!.height).toBeGreaterThanOrEqual(44)
      expect(settings!.width).toBeGreaterThanOrEqual(44)
      expect(settings!.x + settings!.width).toBeLessThanOrEqual(declineBox!.x)
      expect(Math.abs(settings!.y - declineBox!.y)).toBeLessThanOrEqual(1)
      expect(bannerBox!.y + bannerBox!.height).toBeLessThanOrEqual(dockBox!.y + 1)
      expect(acceptBox!.height).toBeGreaterThanOrEqual(44)
      expect(declineBox!.height).toBe(acceptBox!.height)
      // The actions share the spare width after reserving each translated label.
      // Keep both labels on one line, inside their respective touch targets.
      for (const action of [accept, decline]) {
        const label = await action.evaluate(button => {
          const textNode = document.createTreeWalker(button, NodeFilter.SHOW_TEXT).nextNode()
          if (!textNode?.textContent?.trim()) throw new Error('Missing consent button label')
          const range = document.createRange()
          range.selectNodeContents(textNode)
          const box = button.getBoundingClientRect()
          const text = range.getBoundingClientRect()
          return {
            width: box.width,
            inside: text.left >= box.left - 1 && text.right <= box.right + 1,
            lines: new Set(Array.from(range.getClientRects()).filter(rect => rect.width > 0).map(rect => rect.top)).size,
          }
        })
        expect(label.width).toBeGreaterThanOrEqual(44)
        expect(label.inside).toBe(true)
        expect(label.lines).toBe(1)
      }
      expect(Math.abs(declineBox!.y - acceptBox!.y)).toBeLessThanOrEqual(1)

      await (analytics ? accept : decline).click()
      await expect(notice).toBeHidden()
      await expect(tip.getByTestId('onboarding-skip')).toBeVisible()
      await tip.getByTestId('onboarding-skip').click()
      await expect(tip).toBeHidden()
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('metravel_consent_v1') ?? '{}').analytics)).toBe(analytics)
      await page.reload({ waitUntil: 'load' })
      await expect(notice).toBeHidden()
      await expect(dock).toBeVisible()
    })
  })
}

for (const width of [390, 1440]) {
  test.describe(`contact field geometry at ${width}px`, () => {
    test.use(viewportProfile({ width, height: width === 390 ? 844 : 900 }, width === 390))

    for (const [locale, fieldNames] of [
      ['ru', ['Имя', 'Email', 'Сообщение']],
      ['pl', ['Imię', 'Email', 'Wiadomość']],
    ] as const) {
      test(`keeps the ${locale} fields readable without horizontal overflow (#3912)`, async ({ page }) => {
        await preacceptCookies(page)
        await page.addInitScript((value) => {
          if (window.top === window) {
            localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
              version: 1, mode: 'explicit', locale: value,
            }))
          }
        }, locale)
        await page.goto('/contact', { waitUntil: 'load' })

        for (const name of fieldNames) {
          const field = page.getByRole('textbox', { name, exact: true })
          await expect(field).toBeVisible()
          await expect.poll(async () => (await field.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(300)
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      })
    }
  })
}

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
    test('@smoke skips the visually hidden contact field without changing the real form (#3634)',async({page})=>{
      await page.goto('/about',{waitUntil:'domcontentloaded'})
      const quests=page.getByTestId('contact-quest-hint-link')
      const name=page.getByPlaceholder('Имя',{exact:true})
      const trap=page.getByTestId('contact-form-honeypot')
      await expect(trap).toHaveAttribute('tabindex','-1')
      await expect(trap).toHaveAttribute('aria-hidden','true')
      expect(await page.locator('body').ariaSnapshot()).not.toContain('Do not fill')
      await quests.focus()
      await page.keyboard.press('Tab')
      await expect(name).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(quests).toBeFocused()
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await expect(page.getByPlaceholder('Email',{exact:true})).toBeFocused()
      // The optional topic choice sits between the email and the message.
      for(const topic of ['none','quest','app','route','other']){
        await page.keyboard.press('Tab')
        await expect(page.getByTestId(`contact-topic-${topic}`)).toBeFocused()
      }
      await page.keyboard.press('Tab')
      await expect(page.getByPlaceholder('Сообщение',{exact:true})).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.getByRole('checkbox',{name:'Согласен на обработку персональных данных',exact:true})).toBeFocused()
    })

    test('@smoke links the email error without changing the address or sending the form (#3732)',async({page})=>{
      await page.goto('/about',{waitUntil:'domcontentloaded'})
      const email=page.getByPlaceholder('Email',{exact:true})
      await email.fill('qa')
      await email.blur()
      await expect(email).toHaveAttribute('aria-invalid','true')
      const error=page.getByTestId('contact-email-error')
      await expect(error).toHaveAttribute('id','about-contact-email-error')
      await expect(email).toHaveAttribute('aria-describedby','about-contact-email-error')
      await expect(error).toHaveAttribute('aria-live','polite')
      await expect(error).toContainText('Неверный e-mail')
      await email.fill('qa@example.com')
      await email.blur()
      await expect(email).not.toHaveAttribute('aria-invalid','true')
      await expect(email).not.toHaveAttribute('aria-describedby',/.+/)
      await expect(error).toBeEmpty()
    })

    test('@smoke names and toggles one cookie choice without saving (#3636)',async({page})=>{
      await page.goto('/cookies',{waitUntil:'domcontentloaded'})
      const group=page.getByRole('radiogroup',{name:'Аналитические инструменты',exact:true})
      const only=group.getByRole('radio',{name:'Только необходимые',exact:true})
      const analytics=group.getByRole('radio',{name:'Необходимые и аналитические',exact:true})
      const save=page.getByRole('button',{name:'Сохранить настройки',exact:true})
      await expect(only).toHaveAttribute('aria-checked','true')
      await expect(analytics).toHaveAttribute('aria-checked','false')
      await expect(only).toHaveAttribute('tabindex','0')
      await expect(analytics).toHaveAttribute('tabindex','-1')
      expect(await group.ariaSnapshot()).toContain('radio "Только необходимые" [checked]')
      const initial=await page.evaluate(()=>localStorage.getItem('metravel_consent_v1'))
      if(mobile) await analytics.tap()
      else {
        await only.focus()
        await page.keyboard.press('ArrowRight')
        await expect(analytics).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(save).toBeFocused()
        await page.keyboard.press('Shift+Tab')
        await expect(analytics).toBeFocused()
      }
      await expect(only).toHaveAttribute('aria-checked','false')
      await expect(analytics).toHaveAttribute('aria-checked','true')
      await expect(analytics).toHaveAttribute('tabindex','0')
      expect(await group.ariaSnapshot()).toContain('radio "Необходимые и аналитические" [checked]')
      if(mobile) await only.tap()
      else {
        await page.keyboard.press('ArrowLeft')
        await expect(only).toBeFocused()
      }
      await expect(only).toHaveAttribute('aria-checked','true')
      await expect(save).toBeEnabled()
      expect(await page.evaluate(()=>localStorage.getItem('metravel_consent_v1'))).toBe(initial)
    })
  })
}
