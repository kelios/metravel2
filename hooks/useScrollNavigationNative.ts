/** Native route scrolling: retain the Fabric measureLayout transaction isolated from DOM code. */
import { useMemo, useRef, useCallback, useEffect } from 'react';
import { Keyboard, type ViewInstance, type ScrollViewInstance } from 'react-native';
import React from 'react';
import type { UseScrollNavigationReturn } from './useScrollNavigation';
export type { UseScrollNavigationReturn } from './useScrollNavigation';

const SECTION_KEYS = [
  'gallery',
  'video',
  'description',
  'recommendation',
  'plus',
  'minus',
  'map',
  'points',
  'near',
  'popular',
  'similar',
  'excursions',
  'comments',
] as const;

const NATIVE_STICKY_SECTION_OFFSET = 156;
export function useScrollNavigation(): UseScrollNavigationReturn {
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const pendingRetriesRef = useRef<Record<string, Array<ReturnType<typeof setTimeout>>>>({});
  const latestNativeRequest = useRef(0);

  useEffect(() => {
    const pending = pendingRetriesRef.current;
    return () => {
      latestNativeRequest.current += 1;
      Object.values(pending).forEach((timers) => timers.forEach(clearTimeout));
    };
  }, []);

  const cancelNativeScroll = useCallback(() => {
    latestNativeRequest.current += 1;
    Object.values(pendingRetriesRef.current).forEach((timers) => timers.forEach(clearTimeout));
    Object.keys(pendingRetriesRef.current).forEach((key) => delete pendingRetriesRef.current[key]);
  }, []);

  const anchors = useMemo(() => {
    const result: Record<string, React.RefObject<ViewInstance | null>> = {};
    SECTION_KEYS.forEach((key) => { result[key] = React.createRef<ViewInstance>(); });
    return result;
  }, []);

  const scrollTo = useCallback(
    (key: string, nativeTarget?: React.RefObject<ViewInstance | null>) => {
      const clearPending = (k: string) => {
        const timers = pendingRetriesRef.current[k];
        if (timers && timers.length) {
          timers.forEach((t) => clearTimeout(t));
        }
        delete pendingRetriesRef.current[k];
      };

      const tryScrollNative = (k: string, onMeasured: (y: number) => boolean): boolean => {
        const anchor = nativeTarget ?? anchors[k];
        const scrollTarget = scrollRef.current as
          | (ScrollViewInstance & { getNativeScrollRef?: () => unknown })
          | null;
        if (!scrollTarget) return false;
        // New Architecture (Fabric): measureLayout требует ref на нативный
        // компонент, а не числовой node handle (findNodeHandle бросает
        // "ref.measureLayout must be called with a ref to a native component").
        // ScrollView.getNativeScrollRef() возвращает нативный ref контейнера —
        // это и есть корректный относительный узел для measureLayout.
        const relativeRef: unknown =
          (typeof scrollTarget.getNativeScrollRef === 'function'
            ? scrollTarget.getNativeScrollRef()
            : null) ?? scrollTarget;
        const anchorNode = anchor?.current as
          | (ViewInstance & { measureLayout?: (...args: unknown[]) => void })
          | null;
        if (!anchorNode || !relativeRef || typeof anchorNode.measureLayout !== 'function') {
          // Секция ещё не смонтирована (ленивый map/points/excursions) —
          // её ref пока null. Сообщаем вызывающему, чтобы он повторил попытку.
          return false;
        }
        try {
          anchorNode.measureLayout(
            relativeRef as never,
            (_x: number, y: number) => {
              const offset = Math.max(0, Math.round(y - NATIVE_STICKY_SECTION_OFFSET));
              if (!onMeasured(offset)) return;
              scrollRef.current?.scrollTo({
                y: offset,
                animated: true,
              });
            },
            () => {
              // measureLayout не смог измерить (узел только что размонтирован) —
              // ретрай вызывающего попробует снова.
            }
          );
          return true;
        } catch {
          return false;
        }
      };

      // На native (как и на web) ленивые секции монтируются с задержкой, поэтому
      // первый measureLayout часто промахивается (anchor.current ещё null) и
      // одноразовый scrollTo молча ничего не делает. Ретраим, пока секция не
      // смонтируется и не измерится — иначе тап по липкой навигации к «Точкам»/
      // «Карте маршрута» не приводит к скроллу.
      // #5557: an open keyboard keeps the focused comment field in view and would pull the page
      // back from the chosen section.
      Keyboard.dismiss();
      const request = ++latestNativeRequest.current;
      // A lazy map/points anchor can measure successfully BEFORE excursions or
      // preceding content finishes expanding. Recheck that particular target
      // for a bounded window, but never scroll again if its offset is unchanged.
      const recheckLayout = ['map', 'points', 'excursions'].includes(key);
      const deadline = Date.now() + (recheckLayout ? 6100 : 2500);
      let lastOffset: number | null = null;
      let measurement = 0;
      let latestCompletedMeasurement = 0;
      const attempt = () => {
        const seq = ++measurement;
        tryScrollNative(key, (offset) => {
          if (request !== latestNativeRequest.current || Date.now() > deadline || seq < latestCompletedMeasurement) return false;
          // Ordinary sections retain the old first-success contract, including
          // measurements already queued when the first success clears timers.
          if (!recheckLayout && lastOffset !== null) return false;
          latestCompletedMeasurement = seq;
          if (lastOffset === offset) return false;
          lastOffset = offset;
          if (!recheckLayout) clearPending(key);
          return true;
        });
      };

      Object.keys(pendingRetriesRef.current).forEach(clearPending);
      pendingRetriesRef.current[key] = [];
      attempt();
      if (lastOffset !== null && !recheckLayout) return;

      const delays = Array.from({ length: 20 }, (_, i) => (i + 1) * 120);
      if (recheckLayout) delays.push(3000, 3600, 4800, 6000);
      delays.forEach((delay, i) => {
        const t = setTimeout(() => {
          if (lastOffset === null || (recheckLayout && delay % 600 === 0)) attempt();
          if (i === delays.length - 1) clearPending(key);
        }, delay);
        pendingRetriesRef.current[key]!.push(t);
      });
    },
    [anchors]
  );

  return useMemo(() => ({ anchors, scrollTo, scrollRef, cancelNativeScroll }), [anchors, scrollTo, scrollRef, cancelNativeScroll]);
}
