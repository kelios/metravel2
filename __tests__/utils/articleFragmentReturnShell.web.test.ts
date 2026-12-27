/**
 * @jest-environment jsdom
 * @jest-environment-options {"url":"https://metravel.by/travels/fixture"}
 */
import { installArticleFragmentReturnShell, buildArticleFragmentReturnShellScript } from '@/utils/articleFragmentReturnShell';

const PAGE = 'https://metravel.by/travels/fixture';
const owner = () => document.querySelector<HTMLElement>('[data-testid="travel-details-scroll"]')!;
const island = () => document.querySelector<HTMLElement>('[data-ssr-html-island="description"]')!;
const link = () => island().querySelector<HTMLAnchorElement>('a')!;
let cleanup: (() => void) | undefined;
function click(options: MouseEventInit = {}) {
  const ev = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...options });
  link().dispatchEvent(ev);
  return ev;
}
function change(hash: string, state: unknown) {
  const previous = location.href;
  history.replaceState(state, '', PAGE + hash);
  window.dispatchEvent(new PopStateEvent('popstate', { state }));
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: previous, newURL: location.href }));
}
function place() {
  document.body.innerHTML = '<div data-testid="travel-details-scroll"><div class="travel-rich-text">Other</div><div class="travel-rich-text" data-ssr-html-island="description"><a href="#hill">Hill</a><h2 id="hill">Hill</h2></div></div>';
  owner().getBoundingClientRect = () => ({ top: 50 }) as DOMRect;
  link().getBoundingClientRect = () => ({ top: 550 - owner().scrollTop }) as DOMRect;
  owner().scrollTop = 300;
}
beforeEach(() => {
  jest.useFakeTimers(); history.replaceState({ router: 'keep' }, '', PAGE); place();
  cleanup = installArticleFragmentReturnShell(window);
});
afterEach(() => { cleanup?.(); document.body.innerHTML = ''; jest.clearAllTimers(); jest.useRealTimers(); jest.restoreAllMocks(); });

it('marks exact current departure and lets native navigation add its own single entry', () => {
  const push = jest.spyOn(history, 'pushState');
  expect(click().defaultPrevented).toBe(false);
  expect(history.state).toEqual({ router:'keep',articleReturn:{ to: PAGE+'#hill',part:1,link:0,top:200,at:expect.any(Number),early:true } });
  expect(push).not.toHaveBeenCalled();
});
it('restores early Back once and corrects browser scroll override until reader input', () => {
  click(); const departure = history.state;
  change('#hill', null); owner().scrollTop=1500;
  change('', departure); expect(owner().scrollTop).toBe(300);
  owner().scrollTop=1500; jest.advanceTimersByTime(70); expect(owner().scrollTop).toBe(300);
  window.dispatchEvent(new Event('wheel')); owner().scrollTop=400;
  jest.advanceTimersByTime(200); expect(owner().scrollTop).toBe(400);
  change('#hill',null); expect(owner().scrollTop).toBe(400); // forward is native, not a second restore
});
it('does not mark modifiers or missing / duplicate fragment targets', () => {
  click({ ctrlKey:true }); expect(history.state.articleReturn).toBeUndefined();
  link().setAttribute('href','#missing'); click(); expect(history.state.articleReturn).toBeUndefined();
  link().setAttribute('href','#hill'); history.replaceState({ router:'keep' },'',PAGE+'#hill'); click(); expect(history.state.articleReturn).toBeUndefined();
});
it('restores early marker after replacement but leaves hydrated clicks to React', () => {
  click(); const departure = history.state; change('#hill',null);
  island().removeAttribute('data-ssr-html-island'); owner().scrollTop=1500;
  change('',departure); expect(owner().scrollTop).toBe(300);
  history.replaceState({router:'stable'},'',PAGE); document.querySelector('a')!.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
  expect(history.state).toEqual({router:'stable'});
});
it('rolls back only its cancelled unchanged departure', () => {
  link().addEventListener('click',e=>e.preventDefault(),{once:true});
  click(); expect(history.state.articleReturn).toBeDefined(); jest.advanceTimersByTime(0);
  expect(history.state).toEqual({router:'keep'});
});
it('serializes into self-contained executable shell', () => {
  cleanup?.(); cleanup = undefined;
  const dispose = new Function('window', 'return ' + buildArticleFragmentReturnShellScript())(window) as () => void;
  expect(typeof dispose).toBe('function');
  dispose();
});
it('aligns the early native hash once the SSR island is replaced, and stops on input', async () => {
  const old = island(); click(); change('#hill', null);
  const replacement = document.createElement('div'); replacement.className='travel-rich-text';
  replacement.innerHTML='<a href="#hill">Hill</a><h2 id="hill">Hill</h2>';
  const target = replacement.querySelector<HTMLElement>('h2')!;
  target.getBoundingClientRect = () => ({ top: 1000 }) as DOMRect;
  target.scrollIntoView = jest.fn(); old.replaceWith(replacement);
  await Promise.resolve();
  expect(target.scrollIntoView).toHaveBeenCalled();
  window.dispatchEvent(new Event('wheel')); jest.advanceTimersByTime(200);
  expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
});
