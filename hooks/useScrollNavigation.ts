/**
 * Кастомный хук для управления навигацией по секциям через скролл
 * Создает anchors и предоставляет функцию скролла к секциям
 */

import { useMemo, useRef, useCallback, useEffect } from 'react';
import type { ViewInstance, ScrollViewInstance } from 'react-native';
import React from 'react';

import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset';

import { listenForSectionNavigation, scrollWebSection } from '@/utils/webSectionScrollAdapter';

export interface UseScrollNavigationReturn {
  anchors: Record<string, React.RefObject<ViewInstance | null>>;
  scrollTo: (key: string, nativeTarget?: React.RefObject<ViewInstance | null>, webBehavior?: 'smooth' | 'instant') => void;
  cancelPendingWebScroll?: () => void;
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

// iOS and Android resolve their explicit platform siblings, never this DOM factory.
const cancelNativeScroll = () => {};

export function useScrollNavigation(): UseScrollNavigationReturn {
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const pendingWebCancel = useRef<(() => void) | null>(null);
  const cancelPendingWebScroll = useCallback(() => pendingWebCancel.current?.(), []);
  useEffect(() => cancelPendingWebScroll, [cancelPendingWebScroll]);

  const anchors = useMemo(() => {
    const result: Record<string, React.RefObject<ViewInstance | null>> = {};
    SECTION_KEYS.forEach((key) => { result[key] = React.createRef<ViewInstance>(); });
    return result;
  }, []);

  const scrollTo = useCallback((key: string, _nativeTarget?: React.RefObject<ViewInstance | null>, webBehavior: 'smooth' | 'instant' = 'smooth') => {
    const tryScrollWeb = (k: string): boolean => {
      if (typeof document === 'undefined' || typeof window === 'undefined') return false;
      return scrollWebSection(k, anchors[k]?.current, scrollRef.current, {
        document, window, resolveOffset: resolveSectionScrollOffset,
        nativeScrollTo: typeof Element !== 'undefined' ? Element.prototype.scrollTo : undefined,
        behavior: webBehavior,
      });
    };
    pendingWebCancel.current?.();
    if (tryScrollWeb(key) || typeof window === 'undefined' || typeof document === 'undefined') return;

    // Ленивые тяжёлые секции (в частности карта) могут появиться через
    // несколько секунд на холодной загрузке. Редкий график ретраев ждёт до
    // 6с, не создавая десятки одинаковых таймеров.
    const timers: ReturnType<typeof setTimeout>[] = [];
    const href = window.location.href;
    const ctrl = new AbortController();
    const cancel = () => {
      // A reentrant same-key scroll may already own the current transaction.
      // Clear only the timers captured by this closure, not the next request.
      timers.forEach(clearTimeout);
      ctrl.abort();
      if (pendingWebCancel.current === cancel) pendingWebCancel.current = null;
    };
    const readerInput = (event: Event) => {
      const owner = document.querySelector('[data-testid="travel-details-scroll"]');
      if (!owner || (event.target instanceof Node && owner.contains(event.target))) cancel();
    };
    pendingWebCancel.current = cancel;
    listenForSectionNavigation(ctrl.signal, readerInput, cancel);

    WEB_LAZY_SECTION_RETRY_DELAYS_MS.forEach((delay, index) => {
      const t = setTimeout(() => {
        if (window.location.href !== href || tryScrollWeb(key) || index === WEB_LAZY_SECTION_RETRY_DELAYS_MS.length - 1) cancel();
      }, delay);
      timers.push(t);
    });
  }, [anchors]);

  return useMemo(() => ({ anchors, scrollTo, scrollRef, cancelNativeScroll, cancelPendingWebScroll }), [anchors, scrollTo, cancelPendingWebScroll]);
}
