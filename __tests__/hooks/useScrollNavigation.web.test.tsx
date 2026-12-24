import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { useScrollNavigation } from '@/hooks/useScrollNavigation.ts';

const STICKY_HEADER_BOTTOM = 64;

/** Липкая шапка приложения: `useScrollNavigation` меряет её по `data-testid`. */
const mountStickyHeader = (bottom = STICKY_HEADER_BOTTOM) => {
  const header = document.createElement('div') as any;
  header.setAttribute('data-testid', 'main-header');
  header.getBoundingClientRect = () => ({ top: 0, bottom, height: bottom } as any);
  document.body.appendChild(header);
  return header;
};

describe('useScrollNavigation (web)', () => {
  beforeEach(() => {
    Platform.OS = 'web' as any;

    // Basic DOM setup
    document.body.innerHTML = `
      <div id="scroll-container" style="height: 200px; overflow-y: auto;">
        <div style="height: 1000px; position: relative;">
          <div data-section-key="description" id="target"></div>
        </div>
      </div>
    `;
    mountStickyHeader();

    // JSDOM doesn't compute layout; we stub rects.
    const container = document.getElementById('scroll-container') as any;
    const target = document.getElementById('target') as any;

    // In JSDOM these layout props are often read-only; define explicitly.
    Object.defineProperty(container, 'scrollTop', { value: 10, writable: true });
    Object.defineProperty(container, 'scrollHeight', { value: 1000, writable: true });
    Object.defineProperty(container, 'clientHeight', { value: 200, writable: true });

    container.getBoundingClientRect = () => ({ top: 0, bottom: 200, left: 0, right: 200, width: 200, height: 200 } as any);
    target.getBoundingClientRect = () => ({ top: 120, bottom: 160, left: 0, right: 200, width: 200, height: 40 } as any);

    // Simulate DOM scroll APIs by mutating scrollTop. This prevents the hook from
    // assuming scrollTo was a no-op and falling back to numeric signatures.
    container.scrollTo = jest.fn((arg1: any, arg2?: any) => {
      if (typeof arg1 === 'object' && arg1) {
        container.scrollTop = Number(arg1.top ?? 0);
        return;
      }
      container.scrollTop = Number(arg2 ?? 0);
    });
    container.scrollBy = jest.fn((arg1: any, arg2?: any) => {
      if (typeof arg1 === 'object' && arg1) {
        container.scrollTop = Number(container.scrollTop ?? 0) + Number(arg1.top ?? 0);
        return;
      }
      container.scrollTop = Number(container.scrollTop ?? 0) + Number(arg2 ?? 0);
    });

    // Make getComputedStyle reflect a scrollable container
    jest.spyOn(window, 'getComputedStyle').mockImplementation((el: any) => {
      if (el && el.id === 'scroll-container') {
        return { overflowY: 'auto' } as any;
      }
      return { overflowY: 'visible' } as any;
    });

    // Avoid async timers in these tests
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('returns to the rating anchor in the page scroll container (#4097)', async () => {
    document.getElementById('target')?.setAttribute('data-section-key', 'rating');
    const { result } = await renderHook(() => useScrollNavigation());
    await act(() => result.current.scrollTo('rating'));
    expect(document.getElementById('scroll-container')?.scrollTop).toBeGreaterThan(10);
  });

  it('scrolls the nearest scrollable container when available', async () => {
    const { result } = await renderHook(() => useScrollNavigation());

    // Patch scrollRef.current so hook can locate the scroll container.
    // In app this is a RN ScrollView instance; for test we mimic getScrollableNode.
    (result.current.scrollRef as any).current = {
      getScrollableNode: () => document.getElementById('scroll-container'),
    };

    await act(() => {
      result.current.scrollTo('description');
    });

    const container: any = document.getElementById('scroll-container');
    expect(container.scrollTo).toHaveBeenCalledTimes(1);

    // Regression guard: should not scroll the window when a container exists
    expect((window as any).scrollTo).not.toHaveBeenCalled();
    expect((window as any).scrollBy).not.toHaveBeenCalled();

    // targetTop = currentTop(10) + (elTop(120) - containerTop(0)) - headerOffset(64) = 66
    expect(container.scrollTo).toHaveBeenCalledWith({ top: 66, behavior: 'smooth' });
  });

  it('applies header offset directly in scrollTo (not via separate scrollBy)', async () => {
    const { result } = await renderHook(() => useScrollNavigation());
    (result.current.scrollRef as any).current = {
      getScrollableNode: () => document.getElementById('scroll-container'),
    };

    await act(() => {
      result.current.scrollTo('description');
      jest.runAllTimers();
    });

    const container: any = document.getElementById('scroll-container');
    // Header offset is baked into the single scrollTo call — no separate scrollBy.
    expect(container.scrollTo).toHaveBeenCalledTimes(1);
    expect(container.scrollBy).not.toHaveBeenCalled();

    // targetTop = 10 + (120 - 0) - 64 = 66
    expect(container.scrollTo).toHaveBeenCalledWith({ top: 66, behavior: 'smooth' });
    expect((window as any).scrollBy).not.toHaveBeenCalled();
  });

  it('falls back to scrollTop assignment when scrollTo throws', async () => {
    const { result } = await renderHook(() => useScrollNavigation());

    const container: any = document.getElementById('scroll-container');

    container.scrollTo = jest
      .fn()
      .mockImplementation((arg1: any, _arg2?: any) => {
        if (typeof arg1 === 'object') {
          throw new Error('Options object signature not supported');
        }
        throw new Error('Numeric signature not supported');
      });

    (result.current.scrollRef as any).current = {
      getScrollableNode: () => container,
    };

    await act(() => {
      result.current.scrollTo('description');
    });

    expect(container.scrollTo).toHaveBeenCalled();
    // targetTop = 10 + (120 - 0) - 64 = 66
    expect(container.scrollTop).toBe(66);

    // Regression guard: should not scroll the window
    expect((window as any).scrollTo).not.toHaveBeenCalled();
  });

  it('falls back to window.scrollTo when no scrollable container is detected', async () => {
    const { result } = await renderHook(() => useScrollNavigation());
    (result.current.scrollRef as any).current = null;

    // Make container appear non-scrollable
    const container: any = document.getElementById('scroll-container');
    Object.defineProperty(container, 'scrollHeight', { value: 200, writable: true });
    Object.defineProperty(container, 'clientHeight', { value: 200, writable: true });

    const origScrollTo = window.scrollTo;
    window.scrollTo = jest.fn() as any;

    await act(() => {
      result.current.scrollTo('description');
      jest.runAllTimers();
    });

    // Falls back to window.scrollTo with header offset baked in
    // targetY = 0 + 120 - 64 = 56
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 56, behavior: 'smooth' });

    window.scrollTo = origScrollTo;
  });

  it('retries and scrolls when section mounts lazily and is only available via ref (regression)', async () => {
    // Remove the target from DOM initially so querySelector by data-section-key fails.
    document.body.innerHTML = `
      <div id="scroll-container" style="height: 200px; overflow-y: auto;">
        <div style="height: 1000px; position: relative;"></div>
      </div>
    `;

    mountStickyHeader();

    const container = document.getElementById('scroll-container') as any;
    Object.defineProperty(container, 'scrollTop', { value: 0, writable: true });
    Object.defineProperty(container, 'scrollHeight', { value: 1000, writable: true });
    Object.defineProperty(container, 'clientHeight', { value: 200, writable: true });
    container.getBoundingClientRect = () => ({ top: 0, bottom: 200, left: 0, right: 200, width: 200, height: 200 } as any);
    container.scrollTo = jest.fn((arg1: any) => {
      if (typeof arg1 === 'object' && arg1) {
        container.scrollTop = Number(arg1.top ?? 0);
      }
    });
    container.scrollBy = jest.fn((arg1: any) => {
      if (typeof arg1 === 'object' && arg1) {
        container.scrollTop = Number(container.scrollTop ?? 0) + Number(arg1.top ?? 0);
      }
    });

    jest.spyOn(window, 'getComputedStyle').mockImplementation((el: any) => {
      if (el && el.id === 'scroll-container') {
        return { overflowY: 'auto' } as any;
      }
      return { overflowY: 'visible' } as any;
    });

    const { result } = await renderHook(() => useScrollNavigation());
    (result.current.scrollRef as any).current = {
      getScrollableNode: () => container,
    };

    // Create the element, but keep the anchor unavailable for longer than the
    // old 2-second retry window to cover a genuinely slow lazy mount.
    const el = document.createElement('div') as any;
    el.getBoundingClientRect = () => ({ top: 120, bottom: 160, left: 0, right: 200, width: 200, height: 40 } as any);

    ;(result.current.anchors as any).description = { current: null };

    expect(document.querySelector('[data-section-key="description"]')).toBeNull();

    await act(() => {
      result.current.scrollTo('description');
    });

    await act(() => {
      jest.advanceTimersByTime(2300);
    });
    expect(container.scrollTo).not.toHaveBeenCalled();

    await act(() => {
      ;(result.current.anchors as any).description.current = el;
      container.appendChild(el);
      jest.advanceTimersByTime(400);
    });

    expect(el.getAttribute('data-section-key')).toBe('description');
    expect(container.scrollTo).toHaveBeenCalled();
    // targetTop = 0 + (120 - 0) - 64 = 56
    expect(container.scrollTo).toHaveBeenCalledWith({ top: 56, behavior: 'smooth' });
  });

  it.each(['keydown', 'pointerdown', 'touchstart', 'wheel', 'url', 'popstate', 'hashchange'] as const)('cancels the real missing-anchor web retry after %s', async (intent) => {
    const container = document.getElementById('scroll-container') as HTMLElement;
    container.dataset.testid = 'travel-details-scroll';
    const target = document.getElementById('target') as HTMLElement;
    target.remove();
    target.dataset.sectionKey = 'comments';
    const { result } = await renderHook(() => useScrollNavigation());
    (result.current.scrollRef as any).current = { getScrollableNode: () => container };
    await act(() => result.current.scrollTo('comments'));
    await act(() => jest.advanceTimersByTime(800));
    if (intent === 'url') window.history.replaceState(null, '', '/another-article');
    else if (intent === 'popstate' || intent === 'hashchange') window.dispatchEvent(new Event(intent));
    else container.dispatchEvent(new Event(intent, { bubbles: true }));
    container.append(target);
    await act(() => jest.advanceTimersByTime(12000));
    expect(container.scrollTo).not.toHaveBeenCalled();
    // Reopening the same section is a new transaction, not a stale retry.
    await act(() => result.current.scrollTo('comments'));
    expect(container.scrollTo).toHaveBeenCalledTimes(1);
    if (intent === 'url') window.history.replaceState(null, '', '/');
  });

  it('an old web retry cannot cancel a reentrant same-key request', async () => {
    const container = document.getElementById('scroll-container') as HTMLElement;
    const target = document.getElementById('target') as HTMLElement;
    target.remove();
    target.dataset.sectionKey = 'comments';
    const { result } = await renderHook(() => useScrollNavigation());
    (result.current.scrollRef as any).current = { getScrollableNode: () => container };
    await act(() => result.current.scrollTo('comments'));
    container.append(target);
    // A scroll listener can synchronously initiate another navigation transaction.
    (container.scrollTo as jest.Mock).mockImplementationOnce((options: ScrollToOptions) => {
      container.scrollTop = options.top!;
      target.remove();
      result.current.scrollTo('comments');
    });
    await act(() => jest.advanceTimersByTime(100));
    expect(container.scrollTo).toHaveBeenCalledTimes(1);
    container.append(target);
    await act(() => jest.advanceTimersByTime(100));
    expect(container.scrollTo).toHaveBeenCalledTimes(2);
    await act(() => jest.runAllTimers());
    expect(container.scrollTo).toHaveBeenCalledTimes(2);
  });

  it('unmount cancels the last web retry and its future late-mounted anchor', async () => {
    const container = document.getElementById('scroll-container') as HTMLElement;
    const target = document.getElementById('target') as HTMLElement;
    target.remove();
    target.dataset.sectionKey = 'comments';
    const { result, unmount } = await renderHook(() => useScrollNavigation());
    (result.current.scrollRef as any).current = { getScrollableNode: () => container };
    await act(() => result.current.scrollTo('comments'));
    await act(() => jest.advanceTimersByTime(250));
    await unmount();
    container.append(target);
    await act(() => jest.runAllTimers());
    expect(container.scrollTo).not.toHaveBeenCalled();
  });

  it('keeps the article at the gallery when an earlier section mounts late', async () => {
    const container = document.getElementById('scroll-container')!;
    const gallery = document.getElementById('target')!;
    gallery.dataset.sectionKey = 'gallery';
    container.scrollTop = 400;
    gallery.getBoundingClientRect = () => ({ top: -400 } as DOMRect);

    const { result } = await renderHook(() => useScrollNavigation());

    await act(() => {
      result.current.scrollTo('similar');
      result.current.scrollTo('gallery');
    });
    expect(container.scrollTop).toBe(0);

    const similar = document.createElement('div');
    similar.dataset.sectionKey = 'similar';
    similar.getBoundingClientRect = () => ({ top: 700 } as DOMRect);
    container.appendChild(similar);

    await act(() => {
      jest.runAllTimers();
    });
    expect(container.scrollTo).toHaveBeenCalledTimes(1);
    expect(container.scrollTop).toBe(0);
  });

  it('does not double-count the header when the container already starts below it (regression)', async () => {
    // Прод-раскладка travel-details: скролл-контейнер начинается ровно под
    // липкой шапкой, поэтому вычитать её высоту ещё раз нельзя — иначе секция
    // паркуется ниже «линии чтения» scrollspy и подсвечивается соседний пункт
    // бокового меню («Плюсы» -> «Рекомендации»).
    const container: any = document.getElementById('scroll-container');
    container.getBoundingClientRect = () => ({
      top: STICKY_HEADER_BOTTOM,
      bottom: STICKY_HEADER_BOTTOM + 200,
      left: 0,
      right: 200,
      width: 200,
      height: 200,
    } as any);

    const { result } = await renderHook(() => useScrollNavigation());
    (result.current.scrollRef as any).current = {
      getScrollableNode: () => container,
    };

    await act(() => {
      result.current.scrollTo('description');
    });

    // targetTop = currentTop(10) + (elTop(120) - containerTop(64)) - offset(0) = 66
    expect(container.scrollTo).toHaveBeenCalledWith({ top: 66, behavior: 'smooth' });
  });
});
