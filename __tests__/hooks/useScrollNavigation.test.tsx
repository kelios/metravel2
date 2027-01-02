import { renderHook, act } from '@testing-library/react-native';
import { Keyboard } from 'react-native';
import { useScrollNavigation } from '@/hooks/useScrollNavigationNative';
import { useScrollNavigation as iosScrollNavigation } from '@/hooks/useScrollNavigation.ios';
import { useScrollNavigation as androidScrollNavigation } from '@/hooks/useScrollNavigation.android';

const NATIVE_STICKY_SECTION_OFFSET = 156;

jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  return {
    ...actual,
    ScrollView: actual.ScrollView,
    View: actual.View,
  };
});

describe('useScrollNavigation', () => {
  it('uses the same native transaction for the iOS and Android entry points', () => {
    expect(iosScrollNavigation).toBe(useScrollNavigation);
    expect(androidScrollNavigation).toBe(useScrollNavigation);
  });
  it('creates anchors for predefined section keys', async () => {
    const { result } = await renderHook(() => useScrollNavigation());

    const keys = Object.keys(result.current.anchors);
    expect(keys).toContain('gallery');
    expect(keys).toContain('map');
    expect(keys).toContain('popular');
  });

  it('scrollTo uses measureLayout and scrollTo when anchor exists', async () => {
    const { result } = await renderHook(() => useScrollNavigation());

    const fakeScrollRef = {
      current: {
        scrollTo: jest.fn(),
      },
    } as any;

    // Подменяем scrollRef
    (result.current as any).scrollRef.current = fakeScrollRef.current;

    const anchor = {
      current: {
        measureLayout: jest.fn((relativeTo, onSuccess) => {
          onSuccess(0, 120);
        }),
      },
    } as any;

    (result.current as any).anchors['map'] = anchor;

    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    await act(() => {
      result.current.scrollTo('map');
    });

    expect(fakeScrollRef.current.scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
    // #5557: an open keyboard would pull the page back to the focused comment field.
    expect(dismiss.mock.invocationCallOrder[0]).toBeLessThan(fakeScrollRef.current.scrollTo.mock.invocationCallOrder[0]);
    dismiss.mockRestore();
  });

  it('measureLayout uses native scroll ref, not a node-handle number (Android-bug 95)', async () => {
    const { result } = await renderHook(() => useScrollNavigation());

    const nativeScrollRef = { __nativeScrollRef: true };
    const getNativeScrollRef = jest.fn(() => nativeScrollRef);
    ;(result.current as any).scrollRef.current = {
      scrollTo: jest.fn(),
      getNativeScrollRef,
    };

    const measureLayout = jest.fn((_relativeTo, onSuccess) => onSuccess(0, 200));
    ;(result.current as any).anchors['description'] = { current: { measureLayout } };

    await act(() => {
      result.current.scrollTo('description');
    });

    expect(getNativeScrollRef).toHaveBeenCalled();
    const relativeArg = measureLayout.mock.calls[0][0];
    // Fabric требует ref на нативный компонент, а не числовой node handle
    expect(relativeArg).toBe(nativeScrollRef);
    expect(typeof relativeArg).not.toBe('number');
  });

  it('retries native scroll when a lazy section mounts after the first tap', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useScrollNavigation());

    const nativeScrollRef = { __nativeScrollRef: true };
    const scrollTo = jest.fn();
    ;(result.current as any).scrollRef.current = {
      scrollTo,
      getNativeScrollRef: () => nativeScrollRef,
    };
    ;(result.current as any).anchors['map'] = { current: null };

    await act(() => {
      result.current.scrollTo('map');
    });

    expect(scrollTo).not.toHaveBeenCalled();

    const measureLayout = jest.fn((_relativeTo, onSuccess) => onSuccess(0, 240));
    ;(result.current as any).anchors['map'] = { current: { measureLayout } };

    await act(() => {
      jest.advanceTimersByTime(120);
    });

    expect(measureLayout).toHaveBeenCalledWith(
      nativeScrollRef,
      expect.any(Function),
      expect.any(Function),
    );
    expect(scrollTo).toHaveBeenCalledWith({ y: 84, animated: true });
    jest.useRealTimers();
  });

  it('keeps retrying when native measureLayout fails before a section can be measured', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useScrollNavigation());

    const nativeScrollRef = { __nativeScrollRef: true };
    const scrollTo = jest.fn();
    ;(result.current as any).scrollRef.current = {
      scrollTo,
      getNativeScrollRef: () => nativeScrollRef,
    };

    const measureLayout = jest
      .fn()
      .mockImplementationOnce((_relativeTo, _onSuccess, onFail) => onFail())
      .mockImplementationOnce((_relativeTo, onSuccess) => onSuccess(0, 360));
    ;(result.current as any).anchors['description'] = { current: { measureLayout } };

    await act(() => {
      result.current.scrollTo('description');
    });

    expect(measureLayout).toHaveBeenCalledTimes(1);
    expect(scrollTo).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(120);
    });

    expect(measureLayout).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenCalledWith({ y: 204, animated: true });
    jest.useRealTimers();
  });

  it.each(['description', 'map', 'points'] as const)(
    'recovers sticky quick jump navigation to %s after a transient native measure failure',
    async (sectionKey) => {
      jest.useFakeTimers();
      const { result } = await renderHook(() => useScrollNavigation());

      const nativeScrollRef = { __nativeScrollRef: true };
      const scrollTo = jest.fn();
      ;(result.current as any).scrollRef.current = {
        scrollTo,
        getNativeScrollRef: () => nativeScrollRef,
      };

      const targetY = sectionKey === 'description' ? 180 : sectionKey === 'map' ? 720 : 960;
      const measureLayout = jest
        .fn()
        .mockImplementationOnce((_relativeTo, _onSuccess, onFail) => onFail())
        .mockImplementationOnce((_relativeTo, onSuccess) => onSuccess(0, targetY));
      ;(result.current as any).anchors[sectionKey] = { current: { measureLayout } };

      await act(() => {
        result.current.scrollTo(sectionKey);
      });

      expect(scrollTo).not.toHaveBeenCalled();

      await act(() => {
        jest.advanceTimersByTime(120);
      });

      expect(scrollTo).toHaveBeenCalledWith({
        y: Math.max(0, targetY - NATIVE_STICKY_SECTION_OFFSET),
        animated: true,
      });
      jest.useRealTimers();
    },
  );

  it('keeps native quick-jump targets below the sticky section navigation', async () => {
    const { result } = await renderHook(() => useScrollNavigation());

    const scrollTo = jest.fn();
    ;(result.current as any).scrollRef.current = {
      scrollTo,
      getNativeScrollRef: () => ({ __nativeScrollRef: true }),
    };
    ;(result.current as any).anchors.points = {
      current: {
        measureLayout: jest.fn((_relativeTo, onSuccess) => onSuccess(0, 960)),
      },
    };

    await act(() => {
      result.current.scrollTo('points');
    });

    expect(scrollTo).toHaveBeenCalledWith({ y: 804, animated: true });
  });

  it('measures a requested article heading and discards a superseded measurement', async () => {
    const { result } = await renderHook(() => useScrollNavigation())
    const nativeScrollRef = { __nativeScrollRef: true }
    const scrollTo = jest.fn()
    Object.assign(result.current.scrollRef, {
      current: { scrollTo, getNativeScrollRef: () => nativeScrollRef },
    })
    let finishFirstMeasure = (_x: number, _y: number) => {}
    const firstHeading = { current: {
      measureLayout: (_relativeTo: unknown, finish: typeof finishFirstMeasure) => {
        finishFirstMeasure = finish
      },
    } }
    const measureSecondHeading = jest.fn((_relativeTo, finish) => finish(0, 900))
    const secondHeading = { current: { measureLayout: measureSecondHeading } }

    await act(() => {
      result.current.scrollTo('travel-answer-bay', firstHeading as never)
      result.current.scrollTo('travel-answer-river', secondHeading as never)
      finishFirstMeasure(0, 500)
    })

    expect(measureSecondHeading).toHaveBeenCalledWith(nativeScrollRef, expect.any(Function), expect.any(Function))
    expect(scrollTo.mock.calls).toEqual([[{ y: 744, animated: true }]])
    expect(result.current.anchors['travel-answer-river']).toBeUndefined()
  })

  it('re-aligns a measured map after the preceding lazy layout grows, without repeat jumps', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useScrollNavigation());
    const scrollTo = jest.fn();
    const nativeScrollRef = {};
    Object.assign(result.current.scrollRef, { current: { scrollTo, getNativeScrollRef: () => nativeScrollRef } });
    let targetY = 360;
    Object.assign(result.current.anchors.map, { current: {
      measureLayout: (_relativeTo: unknown, finish: (x: number, y: number) => void) => finish(0, targetY),
    } });

    await act(() => result.current.scrollTo('map'));
    expect(scrollTo.mock.calls).toEqual([[{ y: 204, animated: true }]]);
    await act(() => jest.advanceTimersByTime(1800));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    targetY = 960;
    await act(() => jest.advanceTimersByTime(600));
    expect(scrollTo.mock.calls).toEqual([[{ y: 204, animated: true }], [{ y: 804, animated: true }]]);
    await act(() => jest.advanceTimersByTime(3600));
    expect(scrollTo).toHaveBeenCalledTimes(2);
    targetY = 1080;
    await act(() => jest.advanceTimersByTime(6000));
    expect(scrollTo).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });

  it('cancels a pending native map correction on reader input, including a queued native measurement', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useScrollNavigation());
    const scrollTo = jest.fn();
    Object.assign(result.current.scrollRef, { current: { scrollTo } });
    let finishMeasure: (x: number, y: number) => void = () => {};
    Object.assign(result.current.anchors.map, { current: {
      measureLayout: (_relativeTo: unknown, finish: typeof finishMeasure) => { finishMeasure = finish; },
    } });
    await act(() => result.current.scrollTo('map'));
    await act(() => finishMeasure(0, 360));
    await act(() => jest.advanceTimersByTime(600));
    await act(() => {
      result.current.cancelNativeScroll();
      finishMeasure(0, 960);
      jest.advanceTimersByTime(6000);
    });
    expect(scrollTo.mock.calls).toEqual([[{ y: 204, animated: true }]]);
    jest.useRealTimers();
  });

  it('accepts only the first successful queued native measurement for ordinary sections', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useScrollNavigation());
    const scrollTo = jest.fn();
    Object.assign(result.current.scrollRef, { current: { scrollTo } });
    const measurements: Array<(x: number, y: number) => void> = [];
    Object.assign(result.current.anchors.description, { current: {
      measureLayout: (_relativeTo: unknown, finish: (x: number, y: number) => void) => measurements.push(finish),
    } });
    await act(() => result.current.scrollTo('description'));
    await act(() => jest.advanceTimersByTime(120));
    expect(measurements).toHaveLength(2);
    await act(() => measurements[0](0, 360));
    await act(() => measurements[1](0, 960));
    expect(scrollTo.mock.calls).toEqual([[{ y: 204, animated: true }]]);
    jest.useRealTimers();
  });

  it('lets a newer native jump supersede all delayed layout corrections', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useScrollNavigation());
    const scrollTo = jest.fn();
    Object.assign(result.current.scrollRef, { current: { scrollTo } });
    let mapY = 360;
    Object.assign(result.current.anchors.map, { current: {
      measureLayout: (_relativeTo: unknown, finish: (x: number, y: number) => void) => finish(0, mapY),
    } });
    Object.assign(result.current.anchors.description, { current: {
      measureLayout: (_relativeTo: unknown, finish: (x: number, y: number) => void) => finish(0, 200),
    } });
    await act(() => result.current.scrollTo('map'));
    await act(() => result.current.scrollTo('description'));
    mapY = 960;
    await act(() => jest.advanceTimersByTime(6000));
    expect(scrollTo.mock.calls).toEqual([[{ y: 204, animated: true }], [{ y: 44, animated: true }]]);
    jest.useRealTimers();
  });

  it('does nothing when anchor or scrollRef is missing', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useScrollNavigation());

    await expect(
      act(() => {
        result.current.scrollTo('non-existing');
        jest.runOnlyPendingTimers();
      })
    ).resolves.toBeUndefined();
    jest.useRealTimers();
  });
});
