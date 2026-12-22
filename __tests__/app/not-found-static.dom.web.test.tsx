import type React from 'react';

let translate:typeof import('@/i18n').translate;
let buildNotFoundSearchHref:(query:string)=>string|null;
let BOOK_IMAGES:typeof import('@/components/home/homeHeroContent').BOOK_IMAGES;
jest.mock('expo-router',()=>({
  Stack:{Screen:()=>null},
  router:{replace:jest.fn()},
  Link:({children,href}:any)=>require('react').createElement('a',{
    href,
    onClick:(event:React.MouseEvent)=>event.preventDefault(),
  },children),
}));
jest.mock('@/components/seo/LazyInstantSEO',()=>({__esModule:true,default:()=>null}));
jest.mock('@/components/ui/Button',()=>({__esModule:true,default:({label}:any)=>require('react').createElement('button',null,label)}));

type FreshScreen={
  act:typeof import('react').act;
  createElement:typeof import('react').createElement;
  hydrateRoot:typeof import('react-dom/client').hydrateRoot;
  renderToPipeableStream:typeof import('react-dom/server.node').renderToPipeableStream;
  NotFoundContent:React.ComponentType;
};

// Новый реестр модулей: отложенный чанк блока восстановления (#4374) ещё не
// исполнен — как в первом запросе экспорта и в холодном документе 404.
const loadFreshScreen=():FreshScreen=>{
  jest.resetModules();
  // Мок иконок из setup.ts кеширует компоненты в global на React первого реестра.
  delete (globalThis as {__expoVectorIconsMock?:unknown}).__expoVectorIconsMock;
  const {act,createElement}=require('react');
  return {
    act,
    createElement,
    hydrateRoot:require('react-dom/client').hydrateRoot,
    renderToPipeableStream:require('react-dom/server.node').renderToPipeableStream,
    NotFoundContent:require('@/components/screens/NotFoundContent').NotFoundContent,
  };
};

// Экспорт ждёт `allReady` (`renderStreamingContent` с нашим патчем): отложенный
// блок дорисовывается в тот же статический документ, а не остаётся резервом.
const renderExportedDocument=(screen:FreshScreen)=>new Promise<string>((resolve,reject)=>{
  const {Writable}=require('stream');
  const chunks:Buffer[]=[];
  const sink=new Writable({write(chunk:Uint8Array,_encoding:string,done:()=>void){chunks.push(Buffer.from(chunk));done();}});
  sink.on('finish',()=>resolve(Buffer.concat(chunks).toString('utf8')));
  const stream=screen.renderToPipeableStream(screen.createElement(screen.NotFoundContent),{
    onAllReady:()=>stream.pipe(sink),
    onShellError:reject,
    onError:reject,
  });
});

const searchSelector='[data-testid="not-found-search"]';
const routesSelector='[data-testid="not-found-popular-routes"]';

beforeAll(()=>{
  jest.resetModules();
  jest.doMock('react-native',()=>jest.requireActual('react-native-web'));
  ({buildSearchQueryHref:buildNotFoundSearchHref}=require('@/utils/homeSearchQuery'));
  ({BOOK_IMAGES}=require('@/components/home/homeHeroContent'));
  ({translate}=require('@/i18n'));
});

it('provides one heading and all three catalogue anchors before JavaScript on the shared 404',async()=>{
  const host=document.createElement('div');
  host.innerHTML=await renderExportedDocument(loadFreshScreen());
  expect(host.querySelectorAll('h1')).toHaveLength(1);
  expect(host.querySelector('h1')?.textContent).toBe(translate('shared:app.missing.stranitsa_ne_naydena_8663ccb9'));
  const landmarks = host.querySelectorAll('nav, [role="navigation"]');
  expect(landmarks).toHaveLength(1);
  expect(Array.from(landmarks[0].querySelectorAll('a'), (link) => link.getAttribute('href'))).toEqual([
    '/search', '/quests', '/books',
  ]);
  expect(landmarks[0].querySelector('a[href="/books"]')?.textContent).toBe(translate('books:back'));
  expect(host.textContent).toContain(translate('shared:app.missing.na_glavnuyu_58d8ad67'));
});


it('lets the browser follow all recovery links after hydration',async()=>{
  const html=await renderExportedDocument(loadFreshScreen());
  const client=loadFreshScreen();
  const host=document.createElement('div');
  host.innerHTML=html;
  document.body.appendChild(host);
  const onRecoverableError=jest.fn();
  let root:ReturnType<FreshScreen['hydrateRoot']>;
  await client.act(async()=>{root=client.hydrateRoot(host,client.createElement(client.NotFoundContent),{onRecoverableError});});

  const intercepted:boolean[]=[];
  const preventActualNavigation=(event:MouseEvent)=>{
    intercepted.push(event.defaultPrevented);
    event.preventDefault();
  };
  document.addEventListener('click',preventActualNavigation);
  try{
    const recoveryLinks=host.querySelectorAll<HTMLAnchorElement>('[role="navigation"] a');
    expect(recoveryLinks).toHaveLength(3);
    recoveryLinks.forEach(link=>link.click());
    expect(intercepted).toEqual([false,false,false]);
    // #4374: карточки популярных маршрутов — такие же документные переходы.
    // Pressable гасит всплытие клика, поэтому смотрим, отменён ли сам клик;
    // попытку навигации jsdom пишет в console.error.
    const routeCards=host.querySelectorAll<HTMLAnchorElement>(`${routesSelector} a`);
    expect(routeCards).toHaveLength(3);
    const consoleError=jest.spyOn(console,'error').mockImplementation(()=>undefined);
    try{
      const followed=Array.from(routeCards,(card)=>card.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,button:0})));
      // jsdom queues default hyperlink navigation on a later timer. Drain it
      // before restoring the spy so it cannot be counted by the search test.
      await client.act(async()=>{await new Promise<void>(resolve=>setTimeout(resolve,0));});
      expect(followed).toEqual([true,true,true]);
      expect(consoleError.mock.calls.filter((call)=>/Not implemented: navigation/.test(String(call[0])))).toHaveLength(3);
    }finally{
      consoleError.mockRestore();
    }
    expect(onRecoverableError).not.toHaveBeenCalled();
  }finally{
    document.removeEventListener('click',preventActualNavigation);
    await client.act(async()=>root.unmount());
    host.remove();
  }
});

// #4374: выход в поиск и три популярных маршрута главной без запроса к API.
it('renders the route search and three popular home routes into the exported 404 before JavaScript',async()=>{
  const fetchSpy=jest.spyOn(globalThis,'fetch' as never);
  try{
    const host=document.createElement('div');
    host.innerHTML=await renderExportedDocument(loadFreshScreen());
    const search=host.querySelector(searchSelector);
    expect(search).not.toBeNull();
    expect(search!.querySelector('input')).not.toBeNull();
    const popular=host.querySelector(routesSelector);
    expect(popular).not.toBeNull();
    expect(popular!.textContent).toContain(translate('home:components.home.HomeHeroPopularSection.populyarnye_marshruty_870b269e'));
    const cards=Array.from(popular!.querySelectorAll('a'));
    expect(cards.map((card)=>card.getAttribute('href'))).toEqual(BOOK_IMAGES.slice(0,3).map((image)=>image.href));
    cards.forEach((card,index)=>{
      expect(card.textContent).toBe(BOOK_IMAGES[index].title);
      // The local Image's intrinsic height must not own the card geometry.
      const frame=card.querySelector('[data-testid="not-found-popular-image"]');
      expect(frame).not.toBeNull();
      expect(frame?.childElementCount).toBe(1);
    });
    // Пять прежних действий и их порядок: поиск выше ряда «Назад» + «На главную», маршруты ниже каталога.
    const text=host.textContent??'';
    const order=[
      translate('shared:app.missing.nazad_50acffff'),
      translate('shared:app.missing.na_glavnuyu_58d8ad67'),
      translate('books:back'),
      BOOK_IMAGES[0].title,
    ].map((label)=>text.indexOf(label));
    expect(order.every((position)=>position>=0)).toBe(true);
    expect([...order].sort((a,b)=>a-b)).toEqual(order);
    expect(host.innerHTML.indexOf('not-found-search')).toBeLessThan(host.innerHTML.indexOf(translate('shared:app.missing.na_glavnuyu_58d8ad67')));
    expect(fetchSpy).not.toHaveBeenCalled();
  }finally{
    fetchSpy.mockRestore();
  }
});

it('opens search results only for a non-empty query',()=>{
  expect(buildNotFoundSearchHref('  ')).toBeNull();
  expect(buildNotFoundSearchHref(' озеро Блед ')).toBe(`/search?search=${encodeURIComponent('озеро Блед')}`);
});

it('hydrates the exported block in place before its chunk loads and submits only a typed query as a document visit',async()=>{
  const html=await renderExportedDocument(loadFreshScreen());
  const client=loadFreshScreen();
  const host=document.createElement('div');
  host.innerHTML=html;
  document.body.appendChild(host);
  const serverInput=host.querySelector(`${searchSelector} input`);
  const serverCard=host.querySelector(`${routesSelector} a`);
  expect(serverInput).not.toBeNull();
  expect(serverCard).not.toBeNull();
  const onRecoverableError=jest.fn();
  // jsdom не умеет документную навигацию и сообщает о ней в console.error:
  // это след `location.assign` (свойства Location в jsdom не подменяются).
  const consoleError=jest.spyOn(console,'error').mockImplementation(()=>undefined);
  const documentVisits=()=>consoleError.mock.calls.filter((call)=>/Not implemented: navigation/.test(String(call[0]))).length;
  let root:ReturnType<FreshScreen['hydrateRoot']>;
  await client.act(async()=>{root=client.hydrateRoot(host,client.createElement(client.NotFoundContent),{onRecoverableError});});
  try{
    expect(onRecoverableError).not.toHaveBeenCalled();
    // Серверные узлы те же: граница гидрирована на месте, резерв не появлялся.
    expect(host.querySelector(`${searchSelector} input`)).toBe(serverInput);
    expect(host.querySelector(`${routesSelector} a`)).toBe(serverCard);
    const input=host.querySelector<HTMLInputElement>(`${searchSelector} input`)!;
    const submit=host.querySelector<HTMLElement>(`${searchSelector} [role="button"]`)!;
    await client.act(async()=>{submit.click();});
    expect(documentVisits()).toBe(0);
    const setValue=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!;
    await client.act(async()=>{
      setValue.call(input,'Tatry');
      input.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await client.act(async()=>{submit.click();});
    // #3893: выдача открывается новым документом, не клиентским переходом из 404.
    expect(documentVisits()).toBe(1);
  }finally{
    consoleError.mockRestore();
    await client.act(async()=>root.unmount());
    host.remove();
  }
});

// #4374: экран 404 статически держит `RootDocumentStack`, он в `_layout` каждой
// страницы. Набор и поиск главной приходят только отложенным чанком.
it('keeps home search and the home route set out of the eagerly loaded 404 module',()=>{
  const fs=require('fs');
  const path=require('path');
  const source:string=fs.readFileSync(path.join(__dirname,'../../components/screens/NotFoundContent.tsx'),'utf8');
  const staticImports=source.match(/^import\s+(?!type\b)[^;]*?from\s+['"][^'"]+['"]/gm)??[];
  expect(staticImports.filter((line)=>/components\/home|\.\/NotFoundRecovery['"]/.test(line))).toEqual([]);
  expect(source).toContain("import('./NotFoundRecovery')");
});
