import {test,expect} from './fixtures'
import {preacceptCookies} from "./helpers/navigation"
import { viewportProfile } from './helpers/mobileProfile'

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
