/**
 * @jest-environment jsdom
 */

import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { useProgressiveLoad } from '@/hooks/useProgressiveLoading';
import { observeProgressiveTarget } from '@/utils/progressiveObserverPool';

type ObserverInstance = {
  callback: IntersectionObserverCallback;
  observe: jest.Mock;
  unobserve: jest.Mock;
  disconnect: jest.Mock;
};

describe('useProgressiveLoad', () => {
  const originalOS = Platform.OS;
  const originalIntersectionObserver = global.IntersectionObserver;
  let observers: ObserverInstance[] = [];

  beforeEach(() => {
    Platform.OS = 'web';
    jest.useFakeTimers();
    observers = [];

    class MockIntersectionObserver {
      callback: IntersectionObserverCallback;
      observe = jest.fn();
      unobserve = jest.fn();
      disconnect = jest.fn();

      constructor(callback: IntersectionObserverCallback) {
        this.callback = callback;
        observers.push(this as unknown as ObserverInstance);
      }
    }

    (global as any).IntersectionObserver = MockIntersectionObserver;
    (window as any).IntersectionObserver = MockIntersectionObserver;
  });

  afterEach(() => {
    Platform.OS = originalOS;
    jest.useRealTimers();
    (global as any).IntersectionObserver = originalIntersectionObserver;
    (window as any).IntersectionObserver = originalIntersectionObserver;
  });

  it('waits for visibility or fallback on web when enabled', async () => {
    const { result } = await renderHook(() =>
      useProgressiveLoad({
        priority: 'low',
        threshold: 0.05,
        rootMargin: '200px',
        fallbackDelay: 800,
        enabled: true,
      }),
    );

    expect(result.current.shouldLoad).toBe(false);

    await act(() => {
      result.current.setElementRef(document.createElement('div'));
    });

    expect(observers).toHaveLength(1);
    expect(observers[0]?.observe).toHaveBeenCalledTimes(1);

    await act(() => {
      observers[0]?.callback([
        {
          target: observers[0]?.observe.mock.calls[0][0],
          time: performance.now(),
          isIntersecting: true,
          intersectionRatio: 1,
        } as IntersectionObserverEntry,
      ], {} as IntersectionObserver);
    });

    expect(result.current.shouldLoad).toBe(true);
  });

  it('loads after fallback delay when element never becomes visible', async () => {
    const { result } = await renderHook(() =>
      useProgressiveLoad({
        priority: 'low',
        threshold: 0.05,
        rootMargin: '200px',
        fallbackDelay: 800,
        enabled: true,
      }),
    );

    await act(() => {
      result.current.setElementRef(document.createElement('div'));
    });

    expect(result.current.shouldLoad).toBe(false);

    await act(() => {
      jest.advanceTimersByTime(800);
    });

    expect(result.current.shouldLoad).toBe(true);
  });

  it('does not load when disabled', async () => {
    const { result } = await renderHook(() =>
      useProgressiveLoad({
        priority: 'low',
        enabled: false,
      }),
    );

    expect(result.current.shouldLoad).toBe(false);
  });

  // #2010: блок финала квеста грузит каталог только по видимости — таймер не
  // должен подменять прокрутку, сколько бы страница ни была открыта.
  it('keeps visibility-only content unloaded by time and loads it on intersection', async () => {
    const { result } = await renderHook(() =>
      useProgressiveLoad({
        priority: 'low',
        threshold: 0,
        enabled: true,
        disableFallbackOnWeb: true,
      }),
    );

    await act(() => {
      result.current.setElementRef(document.createElement('div'));
    });
    expect(observers).toHaveLength(1);

    await act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(result.current.shouldLoad).toBe(false);

    await act(() => {
      observers[0]?.callback([
        {
          target: observers[0]?.observe.mock.calls[0][0],
          time: performance.now(),
          isIntersecting: true,
          intersectionRatio: 1,
        } as IntersectionObserverEntry,
      ], {} as IntersectionObserver);
    });
    expect(result.current.shouldLoad).toBe(true);
  });

  it('loads visibility-only content when IntersectionObserver is unavailable', async () => {
    delete (window as any).IntersectionObserver;
    delete (global as any).IntersectionObserver;

    const { result } = await renderHook(() =>
      useProgressiveLoad({
        priority: 'low',
        enabled: true,
        disableFallbackOnWeb: true,
      }),
    );

    expect(result.current.shouldLoad).toBe(true);
  });

  it('pools equal options without one target loading or disconnecting another', async () => {
    const options={priority:'low' as const,threshold:0.1,rootMargin:'200px',disableFallbackOnWeb:true};
    const a=await renderHook(()=>useProgressiveLoad(options));
    const b=await renderHook(()=>useProgressiveLoad(options));
    const c=await renderHook(()=>useProgressiveLoad({...options,threshold:0.2}));
    const targetA=document.createElement('div'),targetB=document.createElement('div'),targetC=document.createElement('div');
    await act(()=>{a.result.current.setElementRef(targetA);b.result.current.setElementRef(targetB);c.result.current.setElementRef(targetC);});
    expect(observers).toHaveLength(2); // formerly 3 observer instances
    expect(observers[0].observe.mock.calls.map(call=>call[0])).toEqual([targetA,targetB]);
    const entry=(target:Element)=>({target,time:performance.now(),isIntersecting:true,intersectionRatio:1} as IntersectionObserverEntry);
    await act(()=>observers[0].callback([entry(targetA),{...entry(targetB),isIntersecting:false,intersectionRatio:0}],{} as IntersectionObserver));
    expect(a.result.current.shouldLoad).toBe(true);expect(b.result.current.shouldLoad).toBe(false);expect(c.result.current.shouldLoad).toBe(false);
    expect(observers[0].unobserve).toHaveBeenCalledWith(targetA);expect(observers[0].disconnect).not.toHaveBeenCalled();
    await act(()=>observers[0].callback([entry(targetB)],{} as IntersectionObserver));
    expect(b.result.current.shouldLoad).toBe(true);expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
    await a.unmount();await b.unmount();await c.unmount();
  });

  it('does not deliver an equal-timestamp queued entry from an earlier target registration',()=>{
    const options={threshold:0,rootMargin:'0px'},now=()=>100;
    const a=document.createElement('div'),b=document.createElement('div');
    const old=jest.fn(),newListener=jest.fn(),other=jest.fn();
    const releaseA=observeProgressiveTarget(window.IntersectionObserver,a,options,old,now);
    const releaseB=observeProgressiveTarget(window.IntersectionObserver,b,options,other,now);
    releaseA();
    const releaseNew=observeProgressiveTarget(window.IntersectionObserver,a,options,newListener,now);
    expect(observers).toHaveLength(2);
    const entry={target:a,time:100,isIntersecting:true,intersectionRatio:1} as IntersectionObserverEntry;
    observers[0].callback([entry],{} as IntersectionObserver);
    expect(old).not.toHaveBeenCalled();expect(newListener).not.toHaveBeenCalled();
    observers[1].callback([entry],{} as IntersectionObserver);
    expect(newListener).toHaveBeenCalledTimes(1);expect(other).not.toHaveBeenCalled();
    releaseNew();releaseB();
  });

  it('keeps deferred sections eager on Android', async () => {
    Platform.OS = 'android';

    const { result } = await renderHook(() =>
      useProgressiveLoad({
        priority: 'low',
        enabled: true,
        disableFallbackOnWeb: true,
      }),
    );

    expect(result.current.shouldLoad).toBe(true);
    expect(observers).toHaveLength(0);
  });
});
