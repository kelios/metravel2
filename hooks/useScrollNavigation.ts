/**
 * Кастомный хук для управления навигацией по секциям через скролл
 * Создает anchors и предоставляет функцию скролла к секциям
 */

import { useMemo, useRef, useCallback, useEffect } from 'react';
import { type ViewInstance, type ScrollViewInstance, Platform } from 'react-native';
import React from 'react';

import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset';

type RecordUnknown = Record<string, unknown>;

type DOMNodeLike = RecordUnknown & {
  _nativeNode?: unknown;
  _domNode?: unknown;
  getBoundingClientRect?: () => DOMRect;
  setAttribute?: (name: string, value: string) => void;
  getAttribute?: (name: string) => string | null;
  scrollTo?: (options: {
    top?: number;
    left?: number;
    x?: number;
    y?: number;
    behavior?: ScrollBehavior;
    animated?: boolean;
  }) => void;
  scrollTop?: number;
  scrollHeight?: number;
  clientHeight?: number;
  parentElement?: HTMLElement | null;
};

type ScrollViewRefLike = RecordUnknown & {
  getScrollableNode?: () => unknown;
  _scrollNode?: unknown;
  _innerViewNode?: unknown;
  _nativeNode?: unknown;
  _domNode?: unknown;
};

const isRecord = (value: unknown): value is RecordUnknown =>
  typeof value === 'object' && value !== null;

const asDOMNodeLike = (value: unknown): DOMNodeLike | null =>
  isRecord(value) ? (value as DOMNodeLike) : null;

const asScrollViewRefLike = (value: unknown): ScrollViewRefLike | null =>
  isRecord(value) ? (value as ScrollViewRefLike) : null;

export interface UseScrollNavigationReturn {
  anchors: Record<string, React.RefObject<ViewInstance | null>>;
  scrollTo: (key: string, nativeTarget?: React.RefObject<ViewInstance | null>) => void;
  scrollRef: React.RefObject<ScrollViewInstance | null>;
  cancelNativeScroll: () => void;
}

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
const WEB_LAZY_SECTION_RETRY_DELAYS_MS = [
  100,
  250,
  450,
  750,
  1200,
  1800,
  2600,
  3600,
  4800,
  6000,
] as const;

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
    if (Platform.OS === 'web') return;
    latestNativeRequest.current += 1;
    Object.values(pendingRetriesRef.current).forEach((timers) => timers.forEach(clearTimeout));
    Object.keys(pendingRetriesRef.current).forEach((key) => delete pendingRetriesRef.current[key]);
  }, []);

  // ✅ АРХИТЕКТУРА: Создаем anchors объект из списка ключей
  const anchors = useMemo(() => {
    const result: Record<string, React.RefObject<ViewInstance | null>> = {};
    SECTION_KEYS.forEach((key) => {
      result[key] = React.createRef<ViewInstance>();
    });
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

      const tryScrollWeb = (k: string): boolean => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return false;

        const resolveElement = (): HTMLElement | null => {
          // Primary: by data attribute (stable across re-renders)
          const byAttr = document.querySelector<HTMLElement>(`[data-section-key="${k}"]`);
          if (byAttr) return byAttr;

          // Fallback: by ref (useful when the section mounted lazily and attribute is not yet assigned)
          try {
            const refAny = anchors[k];
            const current = asDOMNodeLike(refAny?.current);
            const node =
              asDOMNodeLike(current?._nativeNode) ||
              asDOMNodeLike(current?._domNode) ||
              current;
            if (!node) return null;
            if (typeof node.getBoundingClientRect !== 'function') return null;

            if (typeof node.setAttribute === 'function') {
              const existing = typeof node.getAttribute === 'function' ? node.getAttribute('data-section-key') : null;
              if (!existing) {
                node.setAttribute('data-section-key', k);
              }
            }

            return node as unknown as HTMLElement;
          } catch {
            return null;
          }
        };

        const el = resolveElement();
        if (!el) return false;

        const canScrollNode = (node: unknown): node is HTMLElement => {
          const domNode = asDOMNodeLike(node);
          if (!domNode) return false;
          if (typeof domNode.getBoundingClientRect !== 'function') return false;
          const sh = Number(domNode.scrollHeight ?? 0);
          const ch = Number(domNode.clientHeight ?? 0);
          const canScrollBySize = sh > ch + 2;
          return canScrollBySize;
        };

        const findScrollableAncestor = (start: HTMLElement | null): HTMLElement | null => {
          if (!start) return null;
          let node: HTMLElement | null = start;
          while (node && node !== document.body) {
            try {
              const style = window.getComputedStyle(node);
              const overflowY = style?.overflowY;
              const isScrollableOverflow = overflowY === 'auto' || overflowY === 'scroll';
              if (isScrollableOverflow && canScrollNode(node)) {
                return node;
              }
            } catch {
              // noop
            }
            node = node.parentElement;
          }
          return null;
        };

        {
          const safeScrollTo = (node: unknown, top: number): boolean => {
            const scrollNode = asDOMNodeLike(node);
            if (!scrollNode) return false;
            const before = Number(scrollNode.scrollTop ?? 0);
            let didCall = false;

            // 1) Standard DOM signature: scrollTo({ top, behavior })
            try {
              if (typeof scrollNode.scrollTo === 'function') {
                scrollNode.scrollTo({ top, behavior: 'smooth' });
                didCall = true;
              }
            } catch {
              // noop
            }

            // If scrollTop didn't change, RNW/webview polyfills may expect x/y/animated object signature
            try {
              const afterObj = Number(scrollNode.scrollTop ?? 0);
              if (typeof scrollNode.scrollTo === 'function' && (!didCall || Math.abs(afterObj - before) < 1)) {
                scrollNode.scrollTo({ x: 0, y: top, animated: true });
                didCall = true;
              }
            } catch {
              // noop
            }

            // Final fallback: assign scrollTop
            try {
              const afterNum = Number(scrollNode.scrollTop ?? 0);
              if (Math.abs(afterNum - before) < 1) {
                scrollNode.scrollTop = top;
                didCall = true;
              }
            } catch {
              // noop
            }

            return didCall;
          };

          const scrollViewAny = asScrollViewRefLike(scrollRef.current);
          const scrollNode: HTMLElement | null =
            (typeof scrollViewAny?.getScrollableNode === 'function' && (asDOMNodeLike(scrollViewAny.getScrollableNode()) as HTMLElement | null)) ||
            (asDOMNodeLike(scrollViewAny?._scrollNode) as HTMLElement | null) ||
            (asDOMNodeLike(scrollViewAny?._innerViewNode) as HTMLElement | null) ||
            (asDOMNodeLike(scrollViewAny?._nativeNode) as HTMLElement | null) ||
            (asDOMNodeLike(scrollViewAny?._domNode) as HTMLElement | null) ||
            null;

          const bestScrollContainer =
            (canScrollNode(scrollNode) ? scrollNode : null) || findScrollableAncestor(el.parentElement);

          // Если у нас есть реальный scroll container (а не window) — скроллим его напрямую
          if (bestScrollContainer && typeof bestScrollContainer.getBoundingClientRect === 'function') {
            const containerRect = bestScrollContainer.getBoundingClientRect();
            const elRect = el.getBoundingClientRect();
            const currentTop = bestScrollContainer.scrollTop ?? 0;
            // Тот же расчёт, что у «линии чтения» scrollspy (useActiveSection),
            // иначе секция паркуется мимо линии и подсвечивается соседний пункт.
            const adjustment = resolveSectionScrollOffset(bestScrollContainer);
            const targetTopRaw = currentTop + (elRect.top - containerRect.top) - adjustment;
            const targetTop = Math.max(0, Math.round(targetTopRaw));

            if (safeScrollTo(bestScrollContainer, targetTop)) {
              return true;
            }
          }

          // Fallback: manual scroll calculation using window/document scroll
          {
            const HEADER_OFFSET = resolveSectionScrollOffset(null);
            const elRect = el.getBoundingClientRect();
            const win = typeof window !== 'undefined' ? window : undefined;
            if (win && typeof win.scrollTo === 'function') {
              const currentScrollY = win.pageYOffset ?? win.scrollY ?? 0;
              const targetY = Math.max(0, Math.round(currentScrollY + elRect.top - HEADER_OFFSET));
              win.scrollTo({ top: targetY, behavior: 'smooth' });
              return true;
            }

            // Last resort: scrollIntoView
            if (typeof el.scrollIntoView === 'function') {
              el.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
              return true;
            }
          }
        }

        return false;
      }

      // Веб: пытаемся использовать DOM и data-section-key для более стабильной прокрутки.
      // Если секция рендерится лениво (defer/lazy), делаем ретраи, чтобы дождаться DOM.
      if (Platform.OS === 'web') {
        // A late-mounting section must not override a more recent navigation.
        Object.keys(pendingRetriesRef.current).forEach(clearPending);
        if (tryScrollWeb(key)) return;

        // Ленивые тяжёлые секции (в частности карта) могут появиться через
        // несколько секунд на холодной загрузке. Редкий график ретраев ждёт до
        // 6с, не создавая десятки одинаковых таймеров.
        pendingRetriesRef.current[key] = [];

        WEB_LAZY_SECTION_RETRY_DELAYS_MS.forEach((delay, index) => {
          const t = setTimeout(() => {
            if (tryScrollWeb(key)) {
              clearPending(key);
            } else if (index === WEB_LAZY_SECTION_RETRY_DELAYS_MS.length - 1) {
              clearPending(key);
            }
          }, delay);
          pendingRetriesRef.current[key]!.push(t);
        });
        return;
      }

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

  return useMemo(() => ({
    anchors,
    scrollTo,
    scrollRef,
    cancelNativeScroll,
  }), [anchors, scrollTo, scrollRef, cancelNativeScroll]);
}
