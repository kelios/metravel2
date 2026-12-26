/**
 * @jest-environment jsdom
 * @jest-environment-options {"url":"https://metravel.by/travels/dolinki"}
 */

import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { toInertHtml } from '@/utils/inertHtml';
import TravelDescriptionHtml from '@/components/travel/TravelDescriptionHtml.web';

let StableContent: (typeof import('@/components/travel/StableContent.web'))['default'];

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    text: '#111111',
    textMuted: '#666666',
    primary: '#0a84ff',
    focus: '#ff00ff',
    surfaceMuted: '#f7f7f7',
    borderLight: '#e5e7eb',
    backgroundSecondary: '#fafafa',
    mutedBackground: '#f3f4f6',
    boxShadows: { card: 'none', light: 'none' },
  }),
}));

const PAGE = 'https://metravel.by/travels/dolinki';
const OWNER_TOP = 54;
// Document offsets of the article: two links to the same section far apart.
const OFFSETS = { index: 700, mill: 6000, toIndexFromMill: 6400, hill: 9000, toIndexFromHill: 9400 };
const html =
  '<h2 id="index">Оглавление</h2><ul><li><a href="#mill">Мельница</a></li><li><a href="#hill">Гора</a></li></ul>' +
  '<h2 id="mill">Мельница</h2><p><a href="#index">к оглавлению</a></p>' +
  '<h2 id="hill">Гора</h2><p><a href="#index">к оглавлению</a></p>';

describe('#4448 return to an authored fragment link of the article body', () => {
  const originalOS = Platform.OS;
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  let owner: HTMLDivElement;
  let links: HTMLAnchorElement[];
  let view: ReturnType<typeof render>;

  /** jsdom has no layout: every element sits at its document offset minus the inner scroll. */
  const place = (element: Element, offset: number) => {
    element.getBoundingClientRect = () => ({ top: OWNER_TOP + offset - owner.scrollTop } as DOMRect);
  };

  /** Browser traversal to a fragment entry: the state arrives first, then hashchange. */
  const traverse = async (hash: string, state: unknown) => {
    const oldURL = window.location.href;
    await act(async () => {
      window.history.replaceState(state, '', `${PAGE}${hash}`);
      window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: window.location.href }));
    });
  };

  beforeAll(async () => {
    StableContent = (await import('@/components/travel/StableContent.web')).default;
  });

  beforeEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    window.history.replaceState({ id: 'router-entry' }, '', PAGE);
    owner = document.createElement('div');
    owner.dataset.testid = 'travel-details-scroll';
    owner.getBoundingClientRect = () => ({ top: OWNER_TOP } as DOMRect);
    document.body.appendChild(owner);
    // The real handler scrolls the inner ScrollView; model it through the same offsets.
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
      owner.scrollTop += this.getBoundingClientRect().top - OWNER_TOP;
    };

    view = render(<StableContent html={html} contentWidth={700} />, { container: owner });
    await placeTargets();
  });

  async function placeTargets() {
    await waitFor(() => expect(owner.querySelectorAll('a[href^="#"]')).toHaveLength(4));
    links = Array.from(owner.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
    place(owner.querySelector('#index')!, OFFSETS.index);
    place(owner.querySelector('#mill')!, OFFSETS.mill);
    place(owner.querySelector('#hill')!, OFFSETS.hill);
    place(links[0], OFFSETS.index + 60);
    place(links[1], OFFSETS.index + 100);
    place(links[2], OFFSETS.toIndexFromMill);
    place(links[3], OFFSETS.toIndexFromHill);
  }

  afterEach(() => {
    owner.remove();
    Element.prototype.scrollIntoView = originalScrollIntoView;
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    window.history.replaceState(null, '', PAGE);
  });

  it('returns Back to the clicked link at its height and Forward to the target', async () => {
    owner.scrollTop = 500;
    const pushState = jest.spyOn(window.history, 'pushState');

    fireEvent.click(links[0]);

    // The real click creates the entry with pushState, which fires no hashchange.
    expect(pushState).toHaveBeenCalledWith({ id: 'router-entry' }, '', '#mill');
    expect(window.location.href).toBe(`${PAGE}#mill`);
    expect(owner.scrollTop).toBe(OFFSETS.mill);
    pushState.mockRestore();

    const departure = { to: `${PAGE}#mill`, part: 0, link: 0, top: OFFSETS.index + 60 - 500, at: 1 };
    await traverse('', { id: 'router-entry', articleReturn: departure });
    expect(owner.scrollTop).toBe(500);

    await traverse('#mill', { id: 'router-entry-1' });
    expect(owner.scrollTop).toBe(OFFSETS.mill);
  });

  it('records an early SSR island click and restores it after the deferred rich renderer replaces the island', async () => {
    view.rerender(<TravelDescriptionHtml html={toInertHtml(html)} fullWidth />);
    await placeTargets();
    expect(owner.querySelector('[data-ssr-html-island="description"]')).not.toBeNull();
    owner.scrollTop = 500;
    const replaceState = jest.spyOn(window.history, 'replaceState');
    const pushState = jest.spyOn(window.history, 'pushState');
    try {
      expect(fireEvent.click(links[0])).toBe(false); // native anchor navigation prevented
      expect(pushState).toHaveBeenCalledTimes(1);
      const marked = replaceState.mock.calls[0][0];
      expect(marked).toMatchObject({ articleReturn: { to: `${PAGE}#mill`, part: 0, link: 0, top: 260 } });
      expect(owner.scrollTop).toBe(OFFSETS.mill);
      view.rerender(<StableContent html={html} contentWidth={700} />);
      await placeTargets();
      expect(owner.querySelector('[data-ssr-html-island="description"]')).toBeNull();
      // WebKit can leave the destination scroll position intact on Back.
      owner.scrollTop = OFFSETS.mill;
      await traverse('', marked);
      expect(owner.scrollTop).toBe(500);
      await traverse('#mill', { id: 'router-entry-1' });
      expect(owner.scrollTop).toBe(OFFSETS.mill);
    } finally {
      replaceState.mockRestore();
      pushState.mockRestore();
    }
  });

  it('restores a link while the readable SSR island is still mounted', async () => {
    view.rerender(<TravelDescriptionHtml html={toInertHtml(html)} fullWidth />);
    await placeTargets();
    owner.scrollTop = 500;
    const replaceState = jest.spyOn(window.history, 'replaceState');
    try {
      fireEvent.click(links[1]);
      const marked = replaceState.mock.calls[0][0];
      expect(marked).toMatchObject({ articleReturn: { to: `${PAGE}#hill`, part: 0, link: 1, top: 300 } });
      await traverse('', marked);
      expect(owner.scrollTop).toBe(500);
      await traverse('#hill', { id: 'router-entry-1' });
      expect(owner.scrollTop).toBe(OFFSETS.hill);
    } finally {
      replaceState.mockRestore();
    }
  });

  it('keeps the original marked Back lease across a body swap with a nonempty departure hash', async () => {
    view.rerender(<TravelDescriptionHtml html={toInertHtml(html)} fullWidth />);
    await placeTargets();
    window.history.replaceState({ id: 'index-entry' }, '', `${PAGE}#index`);
    owner.scrollTop = 500;
    const replaceState = jest.spyOn(window.history, 'replaceState');
    try {
      fireEvent.click(links[0]);
      const marked = replaceState.mock.calls[0][0];
      await traverse('#index', marked);
      expect(owner.scrollTop).toBe(500);
      // The rich renderer would normally re-run #index on mount. It must not
      // override this Back entry, and the original lease must survive cleanup.
      view.rerender(<StableContent html={html} contentWidth={700} />);
      expect(owner.scrollTop).toBe(500);
      await placeTargets();
      owner.scrollTop = OFFSETS.index; // late browser/layout overwrite after replacement
      await waitFor(() => expect(owner.scrollTop).toBe(500));
      window.dispatchEvent(new Event('wheel'));
      owner.scrollTop = 777;
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 160)); });
      expect(owner.scrollTop).toBe(777);
      await traverse('#mill', { id: 'mill-entry' });
      expect(owner.scrollTop).toBe(OFFSETS.mill);
    } finally { replaceState.mockRestore(); }
  });

  it('does not navigate globally from an offline SSR island or a retained second owner', async () => {
    view.rerender(<TravelDescriptionHtml html={toInertHtml(html)} fullWidth />);
    await placeTargets();
    const offline = document.createElement('div');
    document.body.prepend(offline);
    const offlineView = render(<TravelDescriptionHtml html={toInertHtml(html)} fullWidth={false} />, { container: offline });
    const retained = document.createElement('div');
    retained.dataset.testid = 'travel-details-scroll';
    retained.style.display = 'none';
    document.body.prepend(retained);
    const retainedView = render(<TravelDescriptionHtml html={toInertHtml(html)} fullWidth />, { container: retained });
    const pushState = jest.spyOn(window.history, 'pushState');
    try {
      // Observe defaultPrevented after product listeners, then prevent jsdom's
      // asynchronous native navigation ourselves. Unmodified outside-owner
      // clicks must not be intercepted by the product.
      const prevented: boolean[] = [];
      const observe = (event: MouseEvent) => {
        if (event.target instanceof Node && (offline.contains(event.target) || retained.contains(event.target))) {
          prevented.push(event.defaultPrevented);
          event.preventDefault();
        }
      };
      document.addEventListener('click', observe);
      try {
        fireEvent.click(offline.querySelector('a')!);
        fireEvent.click(retained.querySelector('a')!);
      } finally { document.removeEventListener('click', observe); }
      expect(prevented).toEqual([false, false]);
      expect(pushState).not.toHaveBeenCalled();
      owner.scrollTop = 500;
      // The hidden duplicate id precedes the live owner in document order.
      // The actual owner's fragment target must still be used.
      fireEvent.click(links[0]);
      expect(owner.scrollTop).toBe(OFFSETS.mill);
      expect(pushState).toHaveBeenCalledTimes(1);
      const oldURL = window.location.href;
      retained.style.display = 'block';
      owner.scrollTop = 888;
      // Ambiguous active owners: no listener may guess which one to scroll.
      await traverse('', { id: 'router-entry', articleReturn: { to: oldURL, part: 0, link: 0, top: 260, at: 1 } });
      expect(owner.scrollTop).toBe(888);
    } finally {
      pushState.mockRestore();
      offlineView.unmount(); retainedView.unmount(); offline.remove(); retained.remove();
    }
  });

  it('acquires the same SSR DOM when a previously hidden owner becomes active', async () => {
    owner.style.display = 'none';
    view.rerender(<TravelDescriptionHtml html={toInertHtml(html)} fullWidth />);
    await placeTargets();
    const originalRoot = owner.querySelector('[data-ssr-html-island="description"]');
    owner.style.display = '';
    owner.scrollTop = 500;
    const pushState = jest.spyOn(window.history, 'pushState');
    const replaceState = jest.spyOn(window.history, 'replaceState');
    try {
      fireEvent.click(links[0]);
      const marked = replaceState.mock.calls[0][0];
      expect(pushState).toHaveBeenCalledTimes(1);
      expect(owner.querySelector('[data-ssr-html-island="description"]')).toBe(originalRoot);
      expect(owner.scrollTop).toBe(OFFSETS.mill);
      await traverse('', marked);
      expect(owner.scrollTop).toBe(500);
    } finally { pushState.mockRestore(); replaceState.mockRestore(); }
  });

  it('rebases the same SSR DOM after committed query and path changes without restoring an old entry', async () => {
    view.rerender(<TravelDescriptionHtml html={toInertHtml(html)} fullWidth />);
    await placeTargets();
    const originalRoot = owner.querySelector('[data-ssr-html-island="description"]');
    const pushState = jest.spyOn(window.history, 'pushState');
    const replaceState = jest.spyOn(window.history, 'replaceState');
    try {
      for (const [index, documentUrl] of [`${PAGE}?source=search`, 'https://metravel.by/travels/another?source=search'].entries()) {
        window.history.replaceState({ id: `document-${index}` }, '', documentUrl);
        owner.scrollTop = 500;
        const before = replaceState.mock.calls.length;
        fireEvent.click(links[0]);
        const marked = replaceState.mock.calls[before][0];
        expect(marked).toMatchObject({ articleReturn: { to: `${documentUrl}#mill`, part: 0, link: 0, top: 260 } });
        expect(pushState).toHaveBeenCalledTimes(index + 1);
        expect(owner.scrollTop).toBe(OFFSETS.mill);
        const oldURL = window.location.href;
        await act(async () => {
          window.history.replaceState(marked, '', documentUrl);
          window.dispatchEvent(new PopStateEvent('popstate', { state: marked }));
          window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: documentUrl }));
        });
        expect(owner.scrollTop).toBe(500);
        expect(owner.querySelector('[data-ssr-html-island="description"]')).toBe(originalRoot);
      }
    } finally { pushState.mockRestore(); replaceState.mockRestore(); }
  });

  it('marks the departure entry before leaving it and keeps the mark out of the new entry', () => {
    owner.scrollTop = 500;
    const replaceState = jest.spyOn(window.history, 'replaceState');

    fireEvent.click(links[1]);

    expect(replaceState).toHaveBeenCalledWith(
      { id: 'router-entry', articleReturn: { to: `${PAGE}#hill`, part: 0, link: 1, top: OFFSETS.index + 100 - 500, at: expect.any(Number) } },
      '',
    );
    expect(window.history.state).toEqual({ id: 'router-entry' });
    replaceState.mockRestore();
  });

  it('returns to the second of two identical links, not to the first one', async () => {
    owner.scrollTop = 9300;
    fireEvent.click(links[3]);
    expect(owner.scrollTop).toBe(OFFSETS.index);

    await traverse('', {
      id: 'router-entry',
      articleReturn: { to: `${PAGE}#index`, part: 0, link: 3, top: OFFSETS.toIndexFromHill - 9300, at: 1 },
    });
    expect(owner.scrollTop).toBe(9300);
  });

  it('returns to the link inside a section the reader had opened by another fragment', async () => {
    // #mill → «к оглавлению» → Back: the reader is at the link under «Мельница», not at its heading.
    window.history.replaceState({ id: 'mill-entry' }, '', `${PAGE}#mill`);
    owner.scrollTop = 6350;
    fireEvent.click(links[2]);
    expect(window.location.href).toBe(`${PAGE}#index`);

    await traverse('#mill', {
      id: 'mill-entry',
      articleReturn: { to: `${PAGE}#index`, part: 0, link: 2, top: OFFSETS.toIndexFromMill - 6350, at: 1 },
    });
    expect(owner.scrollTop).toBe(6350);
  });

  it('returns to the link of its own text block when another block has the same link at the same place', async () => {
    // Description and recommendations are separate blocks, each listening to history.
    const second = document.createElement('div');
    owner.appendChild(second);
    render(<StableContent html='<p><a href="#mill">к мельнице</a></p>' contentWidth={700} />, { container: second });
    await waitFor(() => expect(second.querySelector('a[href="#mill"]')).not.toBeNull());
    place(second.querySelector('a')!, 12000);
    owner.scrollTop = 500;
    const replaceState = jest.spyOn(window.history, 'replaceState');
    fireEvent.click(links[0]);
    const departure = (replaceState.mock.calls[0][0] as { articleReturn: { part: number } }).articleReturn;
    replaceState.mockRestore();
    expect(departure.part).toBe(0);

    await traverse('', { id: 'router-entry', articleReturn: departure });

    expect(owner.scrollTop).toBe(500);
  });

  it('tells Forward from Back when the neighbours of an entry share one address', async () => {
    // Contents → «Мельница» → «к оглавлению»: #index, #mill, #index. Forward into #mill
    // comes from the very address its own mark points to.
    window.history.replaceState({ id: 'index-entry' }, '', `${PAGE}#index`);
    owner.scrollTop = 500;
    const index = { to: `${PAGE}#mill`, part: 0, link: 0, top: 260, at: 1 };
    const mill = { to: `${PAGE}#index`, part: 0, link: 2, top: OFFSETS.toIndexFromMill - 6350, at: 2 };
    fireEvent.click(links[0]);
    fireEvent.click(links[2]);

    await traverse('#mill', { id: 'mill-entry', articleReturn: mill });
    expect(owner.scrollTop).toBe(6350);
    await traverse('#index', { id: 'index-entry', articleReturn: index });
    expect(owner.scrollTop).toBe(500);

    await traverse('#mill', { id: 'mill-entry', articleReturn: mill });
    expect(owner.scrollTop).toBe(OFFSETS.mill);
  });

  it('returns to a link that led to the address already open, where no hashchange comes', async () => {
    window.history.replaceState({ id: 'index-entry' }, '', `${PAGE}#index`);
    owner.scrollTop = 9300;
    fireEvent.click(links[3]);
    expect(owner.scrollTop).toBe(OFFSETS.index);
    const traverseSameAddress = (state: unknown) => act(async () => {
      window.history.replaceState(state, '');
      window.dispatchEvent(new PopStateEvent('popstate', { state }));
    });

    await traverseSameAddress({
      id: 'index-entry',
      articleReturn: { to: `${PAGE}#index`, part: 0, link: 3, top: OFFSETS.toIndexFromHill - 9300, at: 1 },
    });
    expect(owner.scrollTop).toBe(9300);

    await traverseSameAddress({ id: 'index-entry-1' });
    expect(owner.scrollTop).toBe(OFFSETS.index);
  });

  it('restores a changed fragment on popstate alone and corrects a late native scroll overwrite', async () => {
    owner.scrollTop = 500;
    fireEvent.click(links[0]);
    const oldURL = window.location.href;
    const departure = { to: oldURL, part: 0, link: 0, top: OFFSETS.index + 60 - 500, at: 1 };
    const state = { id: 'router-entry', articleReturn: departure };
    await act(async () => {
      window.history.replaceState(state, '', PAGE);
      window.dispatchEvent(new PopStateEvent('popstate', { state }));
    });
    expect(owner.scrollTop).toBe(500);
    // Duplicate hashchange is not a new restoration or direction change.
    window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: PAGE }));
    owner.scrollTop = OFFSETS.mill; // WebKit persisted-scroll restoration wins the first write.
    await waitFor(() => expect(owner.scrollTop).toBe(500));
    // Once the reader actually scrolls, no further relocation is permitted.
    window.dispatchEvent(new Event('wheel'));
    owner.scrollTop = 800;
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 160)); });
    expect(owner.scrollTop).toBe(800);
    await act(async () => {
      window.history.replaceState({ id: 'router-entry-1' }, '', oldURL);
      window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    });
    expect(owner.scrollTop).toBe(OFFSETS.mill);
  });

  it('does not restore when a backgrounded timer wakes after its bounded deadline', async () => {
    jest.useFakeTimers();
    try {
      owner.scrollTop = 500;
      fireEvent.click(links[0]);
      const oldURL = window.location.href;
      const departure = { to: oldURL, part: 0, link: 0, top: OFFSETS.index + 60 - 500, at: 1 };
      await traverse('', { id: 'router-entry', articleReturn: departure });
      expect(owner.scrollTop).toBe(500);
      // A suspended/backgrounded page wakes well after the 900ms ownership
      // window. The pending callback must not perform even one stale write.
      owner.scrollTop = 800;
      jest.setSystemTime(Date.now() + 1000);
      await act(async () => { jest.advanceTimersByTime(70); });
      expect(owner.scrollTop).toBe(800);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the reader in place when the entry was marked for another destination', async () => {
    window.history.replaceState({ id: 'hill-entry' }, '', `${PAGE}#hill`);
    owner.scrollTop = 4321;

    await traverse('', { id: 'router-entry', articleReturn: { to: `${PAGE}#mill`, part: 0, link: 0, top: 260, at: 1 } });

    expect(owner.scrollTop).toBe(4321);
  });
});
