import { followArticlePermalink } from '@/hooks/travelArticlePermalink.web';
import { focusQuickJumpTarget, captureArticleAtFallbackActivation } from '@/components/travel/details/quickJumpFocus.web';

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

it('delegates an actual keyboard request once and never runs the fallback focus loop', async () => {
  const { owner, title } = fixture();
  const origin = document.createElement('button');
  owner.prepend(origin);
  origin.focus();
  const stop = jest.fn();
  const claim = jest.fn((event: Event) => {
    const detail = (event as CustomEvent).detail;
    expect(detail.owner).toBe(owner);
    expect(detail.origin).toBe(origin);
    expect(detail.claim(() => stop)).toBe(true);
    expect(detail.claim(() => jest.fn())).toBe(false);
  });
  window.addEventListener('article-keyboard-jump', claim);
  try {
    const releaseTrigger = focusQuickJumpTarget('comments', 'Enter', origin);
    await tick();
    expect(claim).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(origin);
    expect(title.hasAttribute('tabindex')).toBe(false);
    // Hydration may replace the triggering chip; the mounted route owns its
    // transaction and a new activation cancels that captured lease.
    releaseTrigger?.();
    expect(stop).not.toHaveBeenCalled();
    window.removeEventListener('article-keyboard-jump', claim);
    const cancel = focusQuickJumpTarget('description', 'Enter', origin);
    expect(stop).toHaveBeenCalledTimes(1);
    cancel?.();
  } finally { window.removeEventListener('article-keyboard-jump', claim); }
});

function keyboardLayoutFixture() {
  const { owner, title } = fixture();
  owner.getBoundingClientRect = () => ({ top: 54, bottom: 844, width: 390, height: 790 }) as DOMRect;
  const rail = document.createElement('div');
  rail.dataset.travelQuickJumps = 'true';
  rail.getBoundingClientRect = () => ({ top: 54, bottom: 107, width: 370, height: 53 }) as DOMRect;
  const origin = document.createElement('button');
  owner.prepend(rail, origin);
  origin.focus();
  let height = 3400;
  Object.defineProperties(owner, { clientHeight: { value: 790 }, scrollHeight: { get: () => height } });
  owner.scrollTop = 1000;
  let absolute = 950;
  const measure = () => {
    const top = absolute - owner.scrollTop;
    return { top, bottom: top + 23, left: 10, right: 380, width: 370, height: 23 } as DOMRect;
  };
  title.getBoundingClientRect = measure;
  owner.scrollTo = jest.fn(options => { owner.scrollTop = Number((options as ScrollToOptions).top ?? 0); }) as typeof owner.scrollTo;
  const controller = new AbortController();
  const retire = jest.fn(() => controller.abort());
  const stop = followArticlePermalink({
    key:'comments',focus:true,href:window.location.href,signal:controller.signal,startedAt:Date.now(),
    readScrollNode:()=>owner,findScrollableContainer:()=>owner,headerOffset:{current:54},
    keyboard:{owner,origin,activationKey:'Enter'},retire,
  });
  return { owner, title, origin, controller, stop, retire, measure, grow: (change: number) => { absolute += change; }, shrinkRange: (change: number) => { height -= change; } };
}

it('does not park an inert first heading while the transition reserve and old smooth position settle', () => {
  jest.useFakeTimers();
  const { owner, title, origin, grow, shrinkRange, stop, retire } = keyboardLayoutFixture();
  const transition = document.createElement('div');
  transition.setAttribute('inert','');
  transition.setAttribute('aria-hidden','true');
  title.parentElement!.before(transition);
  transition.append(title.parentElement!);
  const ownScroll = owner.scrollTo as jest.Mock;
  try {
    jest.advanceTimersByTime(450);
    expect(ownScroll).not.toHaveBeenCalled();
    expect(owner.scrollTop).toBe(1000);
    expect(document.activeElement).toBe(origin);
    expect(title.hasAttribute('tabindex')).toBe(false);
    // Actual C34: first H2 inert; the already-issued smooth movement and
    // a large transition reserve contraction occur before exposure.
    owner.scrollTop += 189;
    grow(-296);
    shrinkRange(296);
    jest.advanceTimersByTime(300);
    expect(ownScroll).not.toHaveBeenCalled();
    expect(owner.scrollTop).toBe(1189);
    expect(title.hasAttribute('tabindex')).toBe(false);
    expect(retire).not.toHaveBeenCalled();
    transition.removeAttribute('inert');
    transition.removeAttribute('aria-hidden');
    jest.advanceTimersByTime(450);
    expect(ownScroll).not.toHaveBeenCalled();
    expect(title.hasAttribute('tabindex')).toBe(false);
    jest.advanceTimersByTime(600);
    expect(title.getBoundingClientRect().top).toBe(107);
    expect(document.activeElement).toBe(title);
    expect(title.tabIndex).toBe(-1);
    expect(ownScroll).toHaveBeenCalledTimes(1);
    // The existing post-park guard still rejects an ambiguous large
    // correlated move; waiting for exposure is not a new anchor exception.
    shrinkRange(100);
    grow(-100);
    owner.scrollTop -= 100;
    const readerTop = owner.scrollTop;
    jest.advanceTimersByTime(800);
    expect(retire).toHaveBeenCalledTimes(1);
    expect(owner.scrollTop).toBe(readerTop);
  } finally { stop(); jest.useRealTimers(); }
});

it('parks a fractional primary heading clear of the actual reading line before focus', () => {
  jest.useFakeTimers();
  const { owner, title, grow, stop, retire } = keyboardLayoutFixture();
  grow(0.5625);
  const ownScroll = owner.scrollTo as jest.Mock;
  ownScroll.mockImplementation((options: ScrollToOptions) => { owner.scrollTop = Math.round(Number(options.top ?? 0)); });
  try {
    jest.advanceTimersByTime(0);
    expect(title.hasAttribute('tabindex')).toBe(false);
    expect(ownScroll).not.toHaveBeenCalled();
    jest.advanceTimersByTime(100);
    expect(title.getBoundingClientRect().top).toBe(107.5625);
    expect(document.activeElement).toBe(title);
    expect(title.tabIndex).toBe(-1);
    expect(retire).not.toHaveBeenCalled();
  } finally { stop(); jest.useRealTimers(); }
});

it('corrects the obscured primary heading and late upstream reflow under one keyboard lease, then yields to silent reader movement', () => {
  jest.useFakeTimers();
  const { owner, title, grow, stop, retire } = keyboardLayoutFixture();
  const focus = jest.spyOn(title,'focus');
  try {
    jest.advanceTimersByTime(100);
    expect(title.getBoundingClientRect().top).toBe(107);
    expect(document.activeElement).toBe(title);
    expect(focus).toHaveBeenCalledTimes(1);
    grow(100);
    jest.advanceTimersByTime(350);
    expect(title.getBoundingClientRect().top).toBe(107);
    expect(document.activeElement).toBe(title);
    expect(focus).toHaveBeenCalledTimes(1);
    owner.scrollTop += 45;
    const readerTop = owner.scrollTop;
    jest.advanceTimersByTime(500);
    expect(retire).toHaveBeenCalledTimes(1);
    grow(200);
    jest.advanceTimersByTime(1000);
    expect(owner.scrollTop).toBe(readerTop);
  } finally { stop(); jest.useRealTimers(); }
});

it('rebinds a disconnected focused lazy heading only while browser fallback focus retains the lease', () => {
  jest.useFakeTimers();
  const { owner, title, grow, stop, measure } = keyboardLayoutFixture();
  try {
    jest.advanceTimersByTime(100);
    expect(document.activeElement).toBe(title);
    const replacement = document.createElement('h2');
    replacement.getBoundingClientRect = measure;
    title.replaceWith(replacement);
    grow(80);
    jest.advanceTimersByTime(350);
    expect(document.activeElement).toBe(replacement);
    expect(replacement.getBoundingClientRect().top).toBe(107);
    const other = document.createElement('button');
    owner.append(other);
    other.focus();
    const readerTop = owner.scrollTop;
    grow(180);
    jest.advanceTimersByTime(1000);
    expect(document.activeElement).toBe(other);
    expect(owner.scrollTop).toBe(readerTop);
  } finally { stop(); jest.useRealTimers(); }
});


it.each([14, 100])('only tolerates a proven small correlated contraction (%ipx)', contraction => {
  jest.useFakeTimers();
  const { owner, title, grow, shrinkRange, stop, retire } = keyboardLayoutFixture();
  try {
    jest.advanceTimersByTime(100);
    expect(document.activeElement).toBe(title);
    shrinkRange(contraction);
    grow(-contraction);
    owner.scrollTop -= contraction;
    const anchoredTop = owner.scrollTop;
    jest.advanceTimersByTime(350);
    expect(owner.scrollTop).toBe(anchoredTop);
    if (contraction === 14) {
      expect(retire).not.toHaveBeenCalled();
      grow(50);
      jest.advanceTimersByTime(400);
      expect(title.getBoundingClientRect().top).toBe(107);
    } else {
      expect(retire).toHaveBeenCalledTimes(1);
      grow(50);
      jest.advanceTimersByTime(400);
      expect(owner.scrollTop).toBe(anchoredTop);
    }
  } finally { stop(); jest.useRealTimers(); }
});

it('yields to uncorrelated silent reader movement before focus and never retakes', () => {
  jest.useFakeTimers();
  const { owner, title, origin, grow, stop, retire } = keyboardLayoutFixture();
  const focus = jest.spyOn(title, 'focus').mockImplementation(() => {});
  try {
    jest.advanceTimersByTime(100);
    expect(document.activeElement).toBe(origin);
    grow(100);
    owner.scrollTop += 45;
    const readerTop = owner.scrollTop;
    jest.advanceTimersByTime(350);
    expect(retire).toHaveBeenCalledTimes(1);
    expect(owner.scrollTop).toBe(readerTop);
    expect(document.activeElement).toBe(origin);
  } finally { focus.mockRestore(); stop(); jest.useRealTimers(); }
});

it('does not retake focus after a section replacement plus silent movement on the same scroller', () => {
  jest.useFakeTimers();
  const { owner, title, measure, stop, retire } = keyboardLayoutFixture();
  try {
    jest.advanceTimersByTime(100);
    expect(document.activeElement).toBe(title);
    const section = document.createElement('section');
    section.dataset.sectionKey = 'comments';
    const replacement = document.createElement('h2');
    replacement.getBoundingClientRect = measure;
    section.append(replacement);
    title.parentElement!.replaceWith(section);
    owner.scrollTop += 45;
    const readerTop = owner.scrollTop;
    jest.advanceTimersByTime(350);
    expect(retire).toHaveBeenCalledTimes(1);
    expect(owner.scrollTop).toBe(readerTop);
    expect(document.activeElement).not.toBe(replacement);
  } finally { stop(); jest.useRealTimers(); }
});

it('ignores a hidden retained owner and refuses ambiguous live owners or changed focus', async () => {
  const hidden = fixture();
  hidden.owner.hidden = true;
  const { owner, title } = fixture();
  const origin = document.createElement('button');
  owner.prepend(origin);
  origin.focus();
  const claim = jest.fn((event: Event) => {
    const detail = (event as CustomEvent).detail;
    expect(detail.owner).toBe(owner);
    detail.claim(() => () => {});
  });
  window.addEventListener('article-keyboard-jump', claim);
  try {
    focusQuickJumpTarget('comments', 'Enter', origin)?.();
    expect(claim).toHaveBeenCalledTimes(1);
    hidden.owner.hidden = false;
    expect(focusQuickJumpTarget('comments', 'Enter', origin)).toBeUndefined();
    expect(claim).toHaveBeenCalledTimes(1);
    hidden.owner.hidden = true;
    const other = document.createElement('button'); owner.append(other); other.focus();
    expect(focusQuickJumpTarget('comments', 'Enter', origin)).toBeUndefined();
    await tick();
    expect(document.activeElement).toBe(other);
    expect(title.hasAttribute('tabindex')).toBe(false);
  } finally { window.removeEventListener('article-keyboard-jump', claim); }
});

it('finds the genuine nested scroller from the title, then retires on owner replacement', () => {
  jest.useFakeTimers();
  const { owner, title } = fixture();
  const origin = document.createElement('button'); owner.prepend(origin); origin.focus();
  const rail = document.createElement('div'); rail.dataset.travelQuickJumps = 'true'; owner.prepend(rail);
  const nested = document.createElement('div');
  nested.append(title.parentElement!); owner.append(nested);
  owner.getBoundingClientRect = () => ({ top:54,bottom:844,width:390,height:790 }) as DOMRect;
  nested.getBoundingClientRect = owner.getBoundingClientRect;
  rail.getBoundingClientRect = () => ({ top:54,bottom:107,width:370,height:53 }) as DOMRect;
  Object.defineProperties(nested, { clientHeight: { value:790 }, scrollHeight:{ value:3400 } });
  nested.scrollTop = 1000;
  let absolute = 950;
  title.getBoundingClientRect = () => ({ top:absolute-nested.scrollTop,bottom:absolute-nested.scrollTop+23,left:10,right:380,width:370,height:23 }) as DOMRect;
  nested.scrollTo = jest.fn(options => { nested.scrollTop = Number((options as ScrollToOptions).top ?? 0); }) as typeof nested.scrollTo;
  const controller = new AbortController();
  const retire = jest.fn(() => controller.abort());
  let bound = owner;
  const stop = followArticlePermalink({ key:'comments',focus:true,href:window.location.href,signal:controller.signal,startedAt:Date.now(),
    readScrollNode:()=>bound,findScrollableContainer: start => nested.contains(start) ? nested : null,headerOffset:{current:54},
    keyboard:{owner,origin,activationKey:'Enter'},retire });
  try {
    jest.advanceTimersByTime(100);
    expect(document.activeElement).toBe(title);
    expect(title.getBoundingClientRect().top).toBe(107);
    expect(owner.scrollTop).toBe(0);
    bound = fixture().owner;
    const formerTop = nested.scrollTop;
    absolute += 100;
    jest.advanceTimersByTime(350);
    expect(retire).toHaveBeenCalledTimes(1);
    expect(nested.scrollTop).toBe(formerTop);
  } finally { stop(); jest.useRealTimers(); }
});

it.each(['hidden', 'collapse', 'opacity', 'display'])('does not capture an AT lease under an invisible ancestor (%s)', kind => {
  const parent = document.createElement('div');
  const origin = document.createElement('button');
  parent.append(origin);
  document.body.append(parent);
  origin.getBoundingClientRect = () => ({ top:54,bottom:98,left:10,right:180,width:170,height:44 }) as DOMRect;
  expect(captureArticleAtFallbackActivation(origin)?.origin).toBe(origin);
  if (kind === 'hidden') parent.hidden = true;
  if (kind === 'collapse') parent.style.visibility = 'collapse';
  if (kind === 'opacity') parent.style.opacity = '0';
  if (kind === 'display') parent.style.display = 'none';
  expect(captureArticleAtFallbackActivation(origin)).toBeUndefined();
});
