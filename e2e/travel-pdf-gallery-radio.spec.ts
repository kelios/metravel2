import {test,expect} from './fixtures';
import type {Locator} from '@playwright/test';
import {FALLBACK_TRAVEL_SLUG,mockFallbackTravelDetails,preacceptCookies} from './helpers/navigation';
import { viewportProfile } from './helpers/mobileProfile';

test.use({storageState:{cookies:[],origins:[]}});
for(const width of [390,1440]){
  test.describe(`PDF gallery at ${width}px`,()=>{
    const mobile=width===390;
    test.use(viewportProfile({width,height:mobile?844:900},mobile));
    test('@smoke uses named single-choice radios in the guest article export (#3685, #3686)',async({page})=>{
      await preacceptCookies(page);
      await page.addInitScript(()=>{
        if(window.top===window)localStorage.setItem('@metravel/locale-preference:v1',JSON.stringify({version:1,mode:'explicit',locale:'en'}));
      });
      await mockFallbackTravelDetails(page);
      await page.goto(`/travels/${FALLBACK_TRAVEL_SLUG}`,{waitUntil:'domcontentloaded'});
      const trigger=mobile
        ?page.getByTestId('travel-details-share-mobile').getByRole('button',{name:'Open export to PDF',exact:true})
        :page.getByTestId('travel-details-side-menu').getByRole('button',{name:'Export to PDF',exact:true});
      if(mobile){
        // The existing article defers mounting its bottom share block until approach/scroll.
        await expect.poll(async()=>{
          if(await trigger.isVisible())return true;
          await page.evaluate(()=>{
            window.scrollBy(0,700);
            document.querySelector('[data-testid="travel-details-scroll"]')?.scrollBy(0,700);
          });
          return false;
        },{timeout:25_000}).toBe(true);
        await trigger.evaluate(element=>element.scrollIntoView({block:'center'}));
        await trigger.tap();
      }else await trigger.click();

      const dialog=page.getByRole('dialog');
      const layout=dialog.getByRole('radiogroup',{name:'Gallery layout',exact:true});
      const cols=dialog.getByRole('radiogroup',{name:'Columns:',exact:true});
      const photos=dialog.getByRole('radiogroup',{name:'Photo on the page:',exact:true});
      const padding=dialog.getByRole('radiogroup',{name:'Padding:',exact:true});
      const radio=(name:string)=>layout.getByRole('radio',{name:`Layout ${name}`,exact:true});
      const count=(group:Locator,n:number)=>group.getByRole('radio',{name:String(n),exact:true});
      const groupState=async (group:Locator,size:number)=>{
        await expect(group.getByRole('radio')).toHaveCount(size);
        await expect(group.getByRole('radio',{checked:true})).toHaveCount(1);
        await expect(group.locator('[role="radio"][aria-checked="false"]')).toHaveCount(size-1);
        await expect(group.locator('[role="radio"][tabindex="0"][aria-checked="true"]')).toHaveCount(1);
        await expect(group.locator('[role="radio"][tabindex="-1"]')).toHaveCount(size-1);
      };
      await expect(dialog.getByText('Speakers:',{exact:true})).toHaveCount(0);
      await expect(dialog.getByText('Usually',{exact:true})).toHaveCount(0);
      await expect(padding.getByRole('radio',{name:'Standard',exact:true})).toHaveAttribute('aria-checked','true');
      for(const [group,size] of [[layout,5],[cols,4],[photos,5],[padding,3]] as const)await groupState(group,size);
      for(const name of ['Grid','Mosaic','Collage','Polaroid','Slideshow'])await expect(radio(name)).toBeAttached();
      const current=layout.getByRole('radio',{checked:true});
      const defaultColumns=cols.getByRole('radio',{checked:true});
      const defaultPhotos=photos.getByRole('radio',{checked:true});
      const oldColumn=Number(await defaultColumns.innerText());
      const oldPhoto=await defaultPhotos.innerText();
      await expect(radio('Grid')).toHaveAttribute('aria-checked','true');
      await expect(radio('Grid')).toHaveCSS('border-top-width','3px');
      const nextColumn=count(cols,oldColumn===4?1:oldColumn+1);

      if(mobile){
        await nextColumn.evaluate(e=>e.scrollIntoView({block:'center'}));
        await nextColumn.tap();
        await expect(nextColumn).toHaveAttribute('aria-checked','true');
        await expect(defaultPhotos).toHaveText(oldPhoto);
        await radio('Collage').evaluate(e=>e.scrollIntoView({block:'center',inline:'center'}));
        await radio('Collage').tap();
      }else{
        await current.focus();
        await page.keyboard.press('Tab');
        await expect(defaultColumns).toBeFocused();
        await page.keyboard.press('ArrowRight');
        await expect(nextColumn).toBeFocused();
        await expect(nextColumn).toHaveAttribute('aria-checked','true');
        await page.keyboard.press('Tab');
        await expect(defaultPhotos).toBeFocused();
        await expect(defaultPhotos).toHaveText(oldPhoto);
        await page.keyboard.press('Shift+Tab');
        await expect(nextColumn).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(radio('Grid')).toBeFocused();
        await page.keyboard.press('ArrowLeft');
        await expect(radio('Slideshow')).toBeFocused();
        await expect(radio('Slideshow')).toHaveAttribute('aria-checked','true');
        await expect(cols).toHaveCount(0);
        await page.keyboard.press('ArrowRight');
        await expect(radio('Grid')).toBeFocused();
        await expect(nextColumn).toHaveAttribute('aria-checked','true');
        await page.keyboard.press('ArrowRight');
        await expect(radio('Mosaic')).toBeFocused();
        await page.keyboard.press('ArrowRight');
        await expect(radio('Collage')).toBeFocused();
      }
      await expect(radio('Collage')).toHaveAttribute('aria-checked','true');
      await expect(radio('Collage')).toHaveCSS('border-top-width','3px');
      await expect(radio('Grid')).toHaveCSS('border-top-width','2px');
      await expect(cols).toHaveCount(0);
      await expect(photos).toHaveCount(0);
      await groupState(layout,5);
      await groupState(padding,3);
    });
  });
}
