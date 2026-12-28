import { followArticlePermalink } from '@/hooks/travelArticlePermalink.web';
import { focusQuickJumpTarget } from '@/components/travel/details/quickJumpFocus.web';

const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
function fixture() {
  const owner = document.createElement('div'); owner.dataset.testid = 'travel-details-scroll';
  const section = document.createElement('section'); section.dataset.sectionKey = 'comments';
  const title = document.createElement('h2'); title.textContent = 'Comments (1)';
  title.getBoundingClientRect = () => ({ top: 80, left: 0, width: 140, height: 36, bottom: 116, right: 140, x: 0, y: 80, toJSON: () => ({}) });
  section.append(title); owner.append(section); document.body.append(owner);
  return { owner, title };
}
afterEach(() => { document.body.innerHTML = ''; });

it('focuses real section heading without scrolling or adding a Tab stop', async () => {
  const { title } = fixture();
  const focus = jest.spyOn(title, 'focus');
  const cancel = focusQuickJumpTarget('comments');
  await tick();
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(title.tabIndex).toBe(-1);
  expect(document.activeElement).toBe(title);
  cancel?.();
});

it('does not steal focus after another user interaction before the deferred heading mounts', async () => {
  const { title } = fixture();
  const cancel = focusQuickJumpTarget('comments');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  await tick();
  expect(document.activeElement).not.toBe(title);
  cancel?.();
});


it('waits for the actual heading to enter the visible viewport before moving focus', async () => {
  const { title } = fixture();
  const section = title.parentElement!;
  section.setAttribute('role', 'region');
  section.getBoundingClientRect = () => ({ top: 0, left: 0, width: 140, height: 2000, bottom: 2000, right: 140, x: 0, y: 0, toJSON: () => ({}) });
  let top = window.innerHeight + 500;
  title.getBoundingClientRect = () => ({ top, left: 0, width: 140, height: 36, bottom: top + 36, right: 140, x: 0, y: top, toJSON: () => ({}) });
  const focus = jest.spyOn(title, 'focus');
  const cancel = focusQuickJumpTarget('comments');
  await tick();
  expect(focus).not.toHaveBeenCalled();
  expect(document.activeElement).not.toBe(section);
  top = 80;
  await new Promise(resolve => setTimeout(resolve, 120));
  expect(document.activeElement).toBe(title);
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  cancel?.();
});

it.each(['Enter', ' '] as const)('does not cancel delayed heading when initiating %s is held but cancels other input', async key => {
  const { owner, title } = fixture();
  const origin = document.createElement('button'); document.body.prepend(origin); origin.focus();
  title.remove();
  const cancel = focusQuickJumpTarget('comments', key);
  origin.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true }));
  await tick();
  owner.querySelector('section')!.append(title);
  await new Promise(resolve => setTimeout(resolve, 120));
  expect(document.activeElement).toBe(title);
  cancel?.();
  origin.focus(); title.remove();
  const cancel2 = focusQuickJumpTarget('comments', key);
  origin.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', repeat: true, bubbles: true }));
  owner.querySelector('section')!.append(title);
  await tick();
  expect(document.activeElement).toBe(origin);
  cancel2?.();
});


it('does not focus the heading under the actual sticky row even if it is inside the scroll owner', async () => {
  const { owner, title } = fixture();
  owner.getBoundingClientRect = () => ({ top: 54, bottom: 844, width: 390, height: 790 }) as DOMRect;
  const rail = document.createElement('div'); rail.dataset.travelQuickJumps = 'true'; owner.prepend(rail);
  rail.getBoundingClientRect = () => ({ top: 54, bottom: 107, width: 370, height: 53 }) as DOMRect;
  let top = 69;
  title.getBoundingClientRect = () => ({ top, bottom: top + 23, left: 71, right: 245, width: 174, height: 23 }) as DOMRect;
  const focus = jest.spyOn(title, 'focus');
  const cancel = focusQuickJumpTarget('comments');
  await tick(); expect(focus).not.toHaveBeenCalled();
  top = 133.5;
  await new Promise(resolve => setTimeout(resolve, 120));
  expect(document.activeElement).toBe(title);
  expect(focus).toHaveBeenCalledTimes(1);
  cancel?.();
});

it.each(['map', 'points', 'comments'])('waits for the primary %s heading despite a visible disclosure and nested title', key => {
  jest.useFakeTimers();
  const { owner, title } = fixture();
  const section = title.parentElement!;
  section.dataset.sectionKey = key;
  section.setAttribute('role', 'region');
  owner.getBoundingClientRect = () => ({ top: 54, bottom: 844, width: 390, height: 790 }) as DOMRect;
  const rail = document.createElement('div');
  rail.dataset.travelQuickJumps = 'true';
  rail.getBoundingClientRect = () => ({ top: 54, bottom: 107, width: 370, height: 53 }) as DOMRect;
  owner.prepend(rail);
  const disclosure = document.createElement('button');
  disclosure.setAttribute('aria-expanded', 'true');
  const nested = document.createElement('h3');
  disclosure.getBoundingClientRect = nested.getBoundingClientRect = () =>
    ({ top: 145, bottom: 189, left: 10, right: 380, width: 370, height: 44 }) as DOMRect;
  section.append(disclosure, nested);
  Object.defineProperties(owner, { clientHeight: { value: 790 }, scrollHeight: { value: 3400 } });
  owner.scrollTop = 1000;
  section.getBoundingClientRect = () => ({ top: 1056 - owner.scrollTop, width: 370, height: 618 }) as DOMRect;
  title.getBoundingClientRect = () => {
    const top = section.getBoundingClientRect().top + 26.5;
    return { top, bottom: top + 23, left: 10, right: 380, width: 370, height: 23 } as DOMRect;
  };
  const origin = document.createElement('button');
  owner.prepend(origin);
  origin.focus();
  const cancel = focusQuickJumpTarget(key, 'Enter');
  const controller = new AbortController();
  followArticlePermalink({
    key, focus: false, layoutOnly: true, href: window.location.href, signal: controller.signal,
    readScrollNode: () => owner, findScrollableContainer: () => owner,
    startedAt: Date.now(), headerOffset: { current: 54 },
  });
  try {
    jest.advanceTimersByTime(800);
    expect(document.activeElement).toBe(origin);
    expect(title.getBoundingClientRect().top).toBe(82.5);
    jest.advanceTimersByTime(650);
    expect(title.getBoundingClientRect().top).toBe(133.5);
    expect(document.activeElement).toBe(title);
    expect(title.tabIndex).toBe(-1);
  } finally {
    controller.abort();
    cancel?.();
    jest.useRealTimers();
  }
});

it('preserves the disclosure target for collapsible sections without a heading', async () => {
  const { title } = fixture();
  const section = title.parentElement!;
  section.dataset.sectionKey = 'description';
  const disclosure = document.createElement('button');
  disclosure.setAttribute('aria-expanded', 'false');
  disclosure.getBoundingClientRect = title.getBoundingClientRect;
  title.replaceWith(disclosure);
  const cancel = focusQuickJumpTarget('description', ' ');
  await tick();
  expect(document.activeElement).toBe(disclosure);
  cancel?.();
});

it('takes over an aligned frame of the initial comments Enter animation and follows later reflow without reclaiming a reader scroll', () => {
  jest.useFakeTimers();
  const { owner, title } = fixture();
  const section = title.parentElement!;
  owner.getBoundingClientRect = () => ({ top: 54, bottom: 844, width: 390, height: 790 }) as DOMRect;
  Object.defineProperties(owner, { clientHeight: { value: 790 }, scrollHeight: { configurable: true, value: 18000 } });
  const rail = document.createElement('div'); rail.dataset.travelQuickJumps = 'true'; owner.prepend(rail);
  rail.getBoundingClientRect = () => ({ top: 54, bottom: 107, width: 370, height: 53 }) as DOMRect;
  let absolute = 15800;
  section.getBoundingClientRect = () => ({ top: absolute - owner.scrollTop, bottom: absolute - owner.scrollTop + 620, width: 370, height: 620 }) as DOMRect;
  title.getBoundingClientRect = () => ({ top: absolute - owner.scrollTop + 26.5, bottom: absolute - owner.scrollTop + 49.5, width: 174, height: 23, left: 71, right: 245 }) as DOMRect;
  const origin = document.createElement('button'); owner.prepend(origin); origin.focus();
  owner.scrollTop = absolute - 107 - 500;
  const goal = absolute - 107;
  setTimeout(() => { owner.scrollTop = goal; }, 1150);
  // The earlier smooth/lazy request crosses the final reading line, then
  // writes another destination under the rail. The tracker must take over
  // on the crossing frame rather than classify the later write as the reader.
  const pending = setTimeout(() => { owner.scrollTop = goal + 76; }, 1250);
  const takeover = jest.fn(() => { clearTimeout(pending); return true; });
  const nativeScroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTo');
  const instant = jest.fn(function (this: Element, options: ScrollToOptions) {
    expect(options.behavior).toBe('instant');
    owner.scrollTop = options.top ?? 0;
  });
  Object.defineProperty(Element.prototype, 'scrollTo', { configurable: true, value: instant });
  const ctrl = new AbortController();
  const focusCancel = focusQuickJumpTarget('comments', 'Enter');
  const cancel = followArticlePermalink({ key: 'comments', href: window.location.href, focus: false, layoutOnly: true,
    signal: ctrl.signal, startedAt: Date.now(), readScrollNode: () => owner, findScrollableContainer: () => owner,
    headerOffset: { current: 54 }, parked: () => ({ scroller: owner, top: goal - 500, goal }), takeOver: takeover });
  try {
    jest.advanceTimersByTime(1800);
    expect(takeover).toHaveBeenCalledTimes(1);
    expect(instant).toHaveBeenCalledWith({ top: goal, behavior: 'instant' });
    expect(title.getBoundingClientRect().top).toBe(133.5);
    expect(document.activeElement).toBe(title);
    absolute += 320;
    Object.defineProperty(owner, 'scrollHeight', { configurable: true, value: 18320 });
    jest.advanceTimersByTime(900);
    expect(title.getBoundingClientRect().top).toBe(133.5);
    expect(document.activeElement).toBe(title);
    owner.scrollTop -= 300; // silent reader movement after a completed park
    const readerTop = owner.scrollTop;
    absolute += 200;
    jest.advanceTimersByTime(3000);
    expect(owner.scrollTop).toBe(readerTop);
  } finally {
    ctrl.abort(); cancel(); focusCancel?.();
    if (nativeScroll) Object.defineProperty(Element.prototype, 'scrollTo', nativeScroll);
    else Reflect.deleteProperty(Element.prototype, 'scrollTo');
    jest.useRealTimers();
  }
});
