import { useState, useEffect, useRef } from 'react';

/**
 * Глубокая проверка равенства для объектов и массивов.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (typeof a !== typeof b) return false;
  
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }
  
  if (typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a as Record<string, unknown>);
    const keysB = Object.keys(b as Record<string, unknown>);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(key => deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
  }
  
  return false;
}

type DebouncePolicy<T> = {
  compare: (previous: T, current: T) => boolean;
  isImmediate?: (value: T) => boolean;
};

/** One value/timer owner. Equivalent rerenders and delay-only changes do not
 * restart a pending value's original deadline. The immediate policy is visible
 * in the current render; pending also covers inputs not yet seen by the effect. */
function useDebouncedValueController<T>(
  value: T, delay: number, { compare, isImmediate }: DebouncePolicy<T>,
): [T, boolean] {
  const [debouncedValue, setDebouncedValue] = useState<T>(() => value);
  const prevValueRef = useRef(value);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, setPending] = useState(false);
  const immediate = Boolean(isImmediate?.(value));

  useEffect(() => {
    if (compare(prevValueRef.current, value)) return;
    prevValueRef.current = value;
    if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;

    if (immediate) {
      setDebouncedValue(() => value);
      setPending(false);
      return;
    }
    setPending(true);
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      setDebouncedValue(() => value);
      setPending(false);
    }, delay);
  }, [value, delay, immediate, compare]);

  useEffect(() => () => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const unseenChange = value !== prevValueRef.current && !compare(prevValueRef.current, value);
  return [immediate ? value : debouncedValue, !immediate && (pending || unseenChange)];
}

/** #2218: pending is true in the render that first carries the changed input. */
export function useDebouncedValueWithPending<T>(value: T, delay: number): [T, boolean] {
  return useDebouncedValueController(value, delay, { compare: deepEqual });
}

/** #2184: immediate values (e.g. empty search) never retain a stale request. */
export function useDebouncedValue<T>(value: T, delay: number, isImmediate?: (value: T) => boolean): T {
  return useDebouncedValueController(value, delay, { compare: deepEqual, isImmediate })[0];
}
