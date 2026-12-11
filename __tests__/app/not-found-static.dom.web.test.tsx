import type React from 'react';

let act:typeof import('react').act;
let createElement:typeof import('react').createElement;
let hydrateRoot:typeof import('react-dom/client').hydrateRoot;
let renderToString:typeof import('react-dom/server').renderToString;
let renderToStaticMarkup:typeof import('react-dom/server').renderToStaticMarkup;
let NotFoundContent:React.ComponentType;
let translate:typeof import('@/i18n').translate;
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

beforeAll(()=>{
  jest.resetModules();
  jest.doMock('react-native',()=>jest.requireActual('react-native-web'));
  ({act,createElement}=require('react'));
  ({hydrateRoot}=require('react-dom/client'));
  ({renderToStaticMarkup,renderToString}=require('react-dom/server.node'));
  ({NotFoundContent}=require('@/components/screens/NotFoundContent'));
  ({translate}=require('@/i18n'));
});

it('provides one heading and all three catalogue anchors before JavaScript on the shared 404',()=>{
  const host=document.createElement('div');
  host.innerHTML=renderToStaticMarkup(createElement(NotFoundContent));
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
  const host=document.createElement('div');
  host.innerHTML=renderToString(createElement(NotFoundContent));
  document.body.appendChild(host);
  const onRecoverableError=jest.fn();
  let root:ReturnType<typeof hydrateRoot>;
  await act(async()=>{root=hydrateRoot(host,createElement(NotFoundContent),{onRecoverableError});});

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
    expect(onRecoverableError).not.toHaveBeenCalled();
  }finally{
    document.removeEventListener('click',preventActualNavigation);
    await act(async()=>root.unmount());
    host.remove();
  }
});
