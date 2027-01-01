import {test,expect} from './fixtures';
import {preacceptCookies} from './helpers/navigation';

test.use({storageState:{cookies:[],origins:[]}});

for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  test(`@smoke book catalogue names links and restores filters at ${viewport.width}px (#3812, #3813)`,async({page})=>{
    await page.setViewportSize(viewport);
    await preacceptCookies(page);
    await page.addInitScript(()=>localStorage.setItem('@metravel/locale-preference:v1',JSON.stringify({version:1,mode:'explicit',locale:'en'})));
    await page.goto('/books',{waitUntil:'domcontentloaded'});
    const catalog=page.locator('main.ready-books');
    for(const slug of ['belarus-quests-1','poland-quests-1','poland-mountains','poland-castles']){
      const selector=`a[href="/books/${slug}"]`;
      const link=catalog.locator(selector);
      const card=catalog.getByRole('article').filter({has:page.locator(selector)});
      const title=await card.getByRole('heading',{level:4}).innerText();
      await expect(link).toHaveAccessibleName(`Explore the book ${title}`);
    }

    for(const [theme,label,slug] of [
      ['castles','Castles','poland-castles'],
      ['quests','Quests','poland-quests-1'],
    ]){
      await catalog.getByRole('radio',{name:label,exact:true}).click();
      await catalog.getByRole('radio',{name:'Poland',exact:true}).click();
      const query=`?theme=${theme}&country=PL`;
      await catalog.locator(`a[href="/books/${slug}${query}"]`).click();
      await expect(page).toHaveURL(url=>url.pathname===`/books/${slug}`&&url.search===query);
      if(theme==='castles'){
        // Desktop uses the named crumb; mobile may show only the context back button.
        const bar=page.getByTestId('header-context-bar');
        const crumb=bar.getByRole('button',{name:'Go to Travel memory books',exact:true});
        const back=bar.getByRole('button',{name:'Back',exact:true});
        await crumb.or(back).filter({visible:true}).click();
      }else{
        const back=page.getByRole('link',{name:'All travel memory books',exact:true});
        await expect(back).toHaveAttribute('href',`/books${query}`);
        await back.click();
      }
      await expect(page).toHaveURL(url=>url.pathname==='/books'&&url.search===query);
      await page.reload({waitUntil:'domcontentloaded'});
      await expect(catalog.getByRole('radio',{name:label,exact:true})).toBeChecked();
      await expect(catalog.getByRole('radio',{name:'Poland',exact:true})).toBeChecked();
    }

    await page.goto('/books/poland-castles?theme=unrecognized&profile=album-a5',{waitUntil:'domcontentloaded'});
    await expect(page.getByRole('link',{name:'All travel memory books',exact:true})).toHaveAttribute('href','/books');
  });
}

for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  test(`@smoke Polish preview distinguishes the section from contents and retains boundary focus at ${viewport.width}px (#3729)`,async({page})=>{
    await page.setViewportSize(viewport);
    await preacceptCookies(page);
    await page.addInitScript(()=>localStorage.setItem('@metravel/locale-preference:v1',JSON.stringify({version:1,mode:'explicit',locale:'pl'})));
    await page.goto('/books/poland-photo',{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Przeglądaj książkę',exact:true}).click();
    const preview=page.locator('.ready-books-preview');
    const section=preview.getByRole('combobox',{name:'Część książki',exact:true});
    await expect(section).toHaveValue('body');
    await section.selectOption('cover');
    await expect(section).toHaveValue('cover');
    await section.selectOption('body');
    // The preview also has disclosures for page extraction and the text layer.
    const contents=preview.locator('details').filter({has:page.locator('summary',{hasText:/^Spis treści$/})});
    await expect(contents.locator('summary')).toHaveText('Spis treści');
    const input=preview.getByRole('spinbutton');
    await input.fill('103');
    await input.press('Enter');
    const next=preview.getByRole('button',{name:'Następna strona',exact:true});
    await next.press('Enter');
    await expect(input).toHaveValue('104');
    await expect(next).toBeDisabled();
    await expect(input).toBeFocused();
    await contents.locator('summary').click();
    const malbork=contents.getByRole('button',{name:/Мальборк|Malbork/i}).first();
    await expect(malbork).toBeVisible();
    const pageNumber=(await malbork.innerText()).match(/^\d+/)?.[0];
    expect(pageNumber).toBeTruthy();
    await malbork.click();
    await expect(input).toHaveValue(pageNumber!);

  });
}
