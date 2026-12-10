import {test,expect} from './fixtures';
import type {Locator} from '@playwright/test';
import {preacceptCookies} from './helpers/navigation';
import { viewportProfile } from './helpers/mobileProfile';

test.use({storageState:{cookies:[],origins:[]}});
test.beforeEach(async({page})=>{
  await preacceptCookies(page);
  await page.addInitScript(()=>localStorage.setItem('@metravel/locale-preference:v1',JSON.stringify({version:1,mode:'explicit',locale:'pl'})));
});

for(const width of [390,1440]){
  test.describe(`Polish guest books at ${width}px`,()=>{
    const mobile=width===390;
    test.use(viewportProfile({width,height:mobile?844:900},mobile));
    const activate=async(locator:Locator)=>{
      if(mobile){
        await locator.evaluate(element=>element.scrollIntoView({block:'center'}));
        await locator.tap();
      }else{
        await locator.focus();
        await expect(locator).toBeFocused();
        await locator.press('Enter');
      }
    };

    test('@smoke keeps A5 in the lower same-book Fantasy link (#3728)',async({page,context})=>{
      await page.goto('/books/poland?profile=album-a5',{waitUntil:'domcontentloaded'});
      await expect(page.getByRole('radio',{name:/^Album A5/})).toBeChecked({timeout:20_000});
      const lower=page.getByRole('region',{name:'Więcej książek',exact:true});
      const fantasy=lower.getByRole('link',{name:/^Polska · Fantasy/});
      const href='/books/poland-fantasy?profile=album-a5';
      await expect(fantasy).toHaveAttribute('href',href);
      const unrelated=await lower.locator('a').evaluateAll(anchors=>anchors.map(node=>node.getAttribute('href')).filter(value=>value?.startsWith('/books/belarus')));
      expect(unrelated.length).toBeGreaterThan(0);
      expect(unrelated.every(url=>!url?.includes('?'))).toBeTruthy();
      const second=await context.newPage();
      await second.goto(new URL(href,page.url()).href,{waitUntil:'domcontentloaded'});
      await expect(second.getByRole('radio',{name:/^Album A5/})).toBeChecked({timeout:20_000});
      await second.close();
      await activate(fantasy);
      await expect(page).toHaveURL(url=>url.pathname+url.search===href);
      await expect(page.getByRole('radio',{name:/^Album A5/})).toBeChecked({timeout:20_000});
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href',/\/books\/poland-fantasy$/);
    });

    test('@smoke remembers Kraków and Brześć separately in the printing directory (#3795)',async({page})=>{
      await page.goto('/books/poland-fantasy',{waitUntil:'domcontentloaded'});
      const summary=page.locator('.rbe-providers > summary').filter({hasText:'Gdzie wydrukować'});
      await expect(summary).toBeVisible({timeout:20_000});
      await activate(summary);
      const directory=page.getByRole('region',{name:'Gdzie wydrukować',exact:true});
      const city=directory.getByRole('combobox',{name:'Miasto'});
      const choose=async(label:string)=>{
        if(mobile){
          await city.evaluate(element=>element.scrollIntoView({block:'center'}));
          await city.tap();
          // Native picker options sit outside the emulated DOM. Commit its
          // option using the browser select API after touching the real control.
          await city.selectOption({label});
        }else{
          await city.focus();
          await expect(city).toBeFocused();
          // Not ArrowDown: on macOS a closed native <select> opens its popup on
          // arrow keys instead of moving the value (#3845), and the step would
          // pick by option order rather than by the city it names.
          await city.selectOption({label});
        }
      };
      await expect(city).toHaveValue('warszawa');
      await choose('Kraków');
      await expect(city).toHaveValue('krakow');
      await expect(directory.getByRole('heading',{name:'Kseropak',exact:true})).toBeVisible();
      await activate(directory.getByRole('button',{name:'Białoruś',exact:true}));
      await expect(city).toHaveValue('minsk');
      await choose('Brześć');
      await expect(city).toHaveValue('brest');
      await activate(directory.getByRole('button',{name:'Polska',exact:true}));
      await expect(city).toHaveValue('krakow');
      await expect(directory.getByRole('heading',{name:'Kseropak',exact:true})).toBeVisible();
      await activate(directory.getByRole('button',{name:'Białoruś',exact:true}));
      await expect(city).toHaveValue('brest');
      await expect(directory.getByRole('heading',{name:'CopyStar',exact:true})).toBeVisible();
    });
  });
}
