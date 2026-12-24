import path from 'node:path';

import { test, expect } from './fixtures';
import { ensureAuthedStorageFallback, mockFakeAuthApis, mockSessionIdentity } from './helpers/auth';
import { gotoWithRetry, preacceptCookies } from './helpers/navigation';

const SCREENSHOTS_DIR = path.join(process.cwd(), '.codex-temp', 'profile-inline-sections');

async function setupPublicProfile(page: import('@playwright/test').Page) {
  await ensureAuthedStorageFallback(page);
  await mockFakeAuthApis(page);
  await preacceptCookies(page);

  await page.route('**/api/**', (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
  });
  await mockSessionIdentity(page, () => 1);

  await page.route('**/api/user/1/profile/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 1,
        user: 1,
        first_name: 'Юлия',
        last_name: '',
        avatar: null,
        cover_photo: null,
        participant_rating: null,
        rank_summary: { level: 5, title: 'Эксперт' },
      }),
    })
  );

  await page.route('**/api/user/subscriptions/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        count: 1,
        next: null,
        previous: null,
        results: [{ user: 42, display_name: 'Анна Путешественница', avatar_url: null, travels_total: 0, travels_preview: [] }],
      }),
    })
  );

  await page.route('**/api/user/subscribers/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        count: 1,
        next: null,
        previous: null,
        results: [{ user: 43, display_name: 'Иван Подписчик', avatar_url: null, travels_total: 0, travels_preview: [] }],
      }),
    })
  );

  await page.route('**/api/achievements/user/1/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        rank: { level: 5, title: 'Эксперт', total_points: 700, badges_count: 13 },
        earned_badges: [],
        peer_received: [],
      }),
    })
  );

  await page.route('**/api/travels/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        count: 13,
        results: Array.from({ length: 12 }, (_, index) => ({
          id: index + 1,
          slug: `route-${index + 1}`,
          name: `Маршрут ${index + 1}`,
          countryName: 'Беларусь',
          travel_image_thumb_url: '',
        })),
      }),
    })
  );
}

test.describe('Public profile inline sections', () => {
  test('keeps routes and own subscription sections under one profile header', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    await page.setViewportSize({ width: 1440, height: 1000 });
    await setupPublicProfile(page);
    await gotoWithRetry(page, '/user/1');

    const subscriptionsTab = page.getByRole('tab', { name: /Подписки/ });
    const subscribersTab = page.getByRole('tab', { name: /Подписчики/ });
    await expect(subscriptionsTab).toBeVisible();
    await expect(subscribersTab).toBeVisible();
    await expect(page.getByText('Ур.5 · Эксперт', { exact: true })).toBeVisible();

    const profileUrl = page.url();
    await subscribersTab.click();
    await expect(page.getByText('Иван Подписчик', { exact: true })).toBeVisible();
    expect(page.url()).toBe(profileUrl);

    await subscriptionsTab.click();
    await expect(page.getByText('Анна Путешественница', { exact: true })).toBeVisible();
    expect(page.url()).toBe(profileUrl);

    const routesTab = page.getByRole('tab', { name: 'Маршруты: 13', exact: true });
    await expect(routesTab).toBeVisible();
    await routesTab.click();
    await expect(page.getByRole('button', { name: 'Показать ещё путешествия автора' })).toBeVisible();
    expect(page.url()).toBe(profileUrl);

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop.png'), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('tab', { name: /Подписки/ })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'mobile.png'), fullPage: true });

    expect(consoleErrors).toEqual([]);
  });
});

test.describe('Guest public profile',()=>{
  test.use({storageState:{cookies:[],origins:[]}});
  for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
    test(`@smoke selection, tab semantics and message login at ${viewport.width}px (#3711, #3645)`,async({page})=>{
      await page.setViewportSize(viewport);
      await preacceptCookies(page);
      await page.route('**/api/user/1/profile/**',route=>route.fulfill({json:{
        id:1,user:1,first_name:'Юлия',rank_summary:{level:5,title:'Эксперт'},
      }}));
      await page.route(/\/api\/achievements\/user\/1\/(?:\?.*)?$/,route=>route.fulfill({json:{
        rank:{level:5,title:'Эксперт',total_points:700,badges_count:13},earned_badges:[],peer_received:[],
      }}));
      await gotoWithRetry(page,'/user/1');
      const achievementsName=/Уровень, значки и достижения/;
      // The mobile footer has its own tablist, with a different «Маршруты» tab.
      const tablist=page.getByRole('tablist').filter({
        has:page.getByRole('tab',{name:achievementsName}),
      });
      const travels=tablist.getByRole('tab',{name:/Маршруты/});
      const achievements=tablist.getByRole('tab',{name:achievementsName});
      await expect(travels).toHaveAttribute('aria-selected','true');
      if(viewport.width===1440){
        await travels.press('ArrowRight');
        await expect(achievements).toBeFocused();
      }else await achievements.click();
      await expect(achievements).toHaveAttribute('aria-selected','true');
      const panel=page.getByRole('tabpanel');
      await expect(panel).toHaveAttribute('id',(await achievements.getAttribute('aria-controls'))!);
      await expect(panel).toHaveAttribute('aria-labelledby',(await achievements.getAttribute('id'))!);
      await expect(page).toHaveURL(url=>url.searchParams.get('tab')==='achievements');
      const direct=page.url();
      await page.reload({waitUntil:'domcontentloaded'});
      await expect(achievements).toHaveAttribute('aria-selected','true');
      await gotoWithRetry(page,direct);
      await expect(achievements).toHaveAttribute('aria-selected','true');
      if(viewport.width===1440){
        await achievements.press('ArrowLeft');
        // Verify the starting focus once the route has committed the roving tab stop.
        await expect(travels).toHaveAttribute('aria-selected','true');
        await expect(travels).toHaveAttribute('tabindex','0');
        await expect(achievements).toHaveAttribute('tabindex','-1');
        await expect(travels).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(tablist.locator(':focus')).toHaveCount(0);
      }else await travels.click();
      await expect(travels).toHaveAttribute('aria-selected','true');
      await expect(page).toHaveURL(url=>!url.searchParams.has('tab'));

      await page.getByTestId('public-profile-write-message').click();
      await expect(page).toHaveURL(url=>url.pathname==='/login'&&url.searchParams.get('redirect')==='/messages?userId=1'&&url.searchParams.get('intent')==='message-author');
      await expect(page.getByText('Войдите, чтобы написать автору',{exact:true})).toBeVisible();
      await page.getByRole('link',{name:/Зарегистрируйтесь/i}).click();
      await expect(page).toHaveURL(url=>url.pathname==='/registration'&&url.searchParams.get('redirect')==='/messages?userId=1');
    });
  }
});

test.describe('Polish public achievements (#3712)',()=>{
  test.use({storageState:{cookies:[],origins:[]}});
  for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
    test(`@smoke stock rank, progression and gear share the Polish locale at ${viewport.width}px`,async({page})=>{
      await page.setViewportSize(viewport);
      await preacceptCookies(page);
      await page.addInitScript(()=>localStorage.setItem('@metravel/locale-preference:v1',JSON.stringify({version:1,mode:'explicit',locale:'pl'})));
      const rank={level:5,title:'Эксперт',total_points:700,badges_count:13};
      const line={
        slug:'fox',name:'Лисья',activity_type:'reader',activity_label:'Читатель',
        description:'Ветка внимательного читателя за просмотры, сохранения и изучение маршрутов.',
        score:250,level:{level:4,title:'Хранитель маршрутов',min_score:150},
        next_level:{level:5,title:'Мудрая лиса',min_score:300},
      };
      await page.route(/\/api\/user\/1\/profile\//,route=>route.fulfill({json:{id:1,user:1,first_name:'Юлия',rank_summary:rank}}));
      await page.route(/\/api\/achievements\/user\/1\/(?:\?.*)?$/,route=>route.fulfill({json:{rank,earned_badges:[],peer_received:[]}}));
      await page.route('**/api/achievements/user/1/progression-lines/**',route=>route.fulfill({json:[line]}));
      await page.route('**/api/achievements/user/1/character/**',route=>route.fulfill({json:{
        user_id:1,active_path:line,visual_details:[{key:'collar',label:'Ошейник',unlocked:true,min_level:1}],
      }}));
      await gotoWithRetry(page,'/user/1?tab=achievements');
      const panel=page.getByRole('tabpanel');
      await expect(panel.getByText('Obroża',{exact:true})).toBeVisible();
      await expect(panel.getByText('Czytelnik',{exact:true})).toBeVisible();
      await expect(panel.getByText(/Ścieżka uważnego czytelnika/)).toBeVisible();
      await expect(panel.locator('[aria-label]').filter({hasText:'Czytelnik'}).first()).toHaveAttribute('aria-label',/Czytelnik.*Strażnik szlaków/);
      await expect(page.getByText(/Ekspert/).first()).toBeVisible();
      await expect(page.getByText(/Эксперт|Ошейник|Лисья/)).toHaveCount(0);
    });
  }
});
