'use strict';

// ✅ FIX: Patch Object.defineProperty FIRST, before any require/import
// In Expo web dev with lazy=true, Metro can occasionally re-evaluate a chunk that contains
// an ESM->CJS wrapper for some packages (notably react-leaflet). The wrapper re-defines
// exports.default via Object.defineProperty, and the second evaluation throws:
// "TypeError: Cannot redefine property: default"
// We treat that specific case as idempotent and ignore the redefinition attempt.
// This MUST be applied before any require() or import() of react-leaflet.
(function() {
  const isWebPlatform = typeof window !== 'undefined' || typeof document !== 'undefined';
  if (!isWebPlatform) return;

  const w = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : {});
  if (w.__metravelDefinePropertyPatched) return;
  w.__metravelDefinePropertyPatched = true;

  const originalDefineProperty = Object.defineProperty;
  const originalDefineProperties = Object.defineProperties;
  const originalReflectDefineProperty = typeof Reflect !== 'undefined' && Reflect.defineProperty
    ? Reflect.defineProperty.bind(Reflect)
    : null;

  const shouldIgnoreDefaultRedefine = function(prop, err) {
    const msg = err && (err.message || String(err));
    if (typeof msg !== 'string') return false;
    if (msg.indexOf('Cannot redefine property: default') === -1) return false;
    return prop === 'default' || prop == null;
  };

  Object.defineProperty = function patchedDefineProperty(obj, prop, descriptor) {
    try {
      return originalDefineProperty(obj, prop, descriptor);
    } catch (err) {
      if (shouldIgnoreDefaultRedefine(prop, err)) {
        return obj;
      }
      throw err;
    }
  };

  Object.defineProperties = function patchedDefineProperties(obj, props) {
    try {
      return originalDefineProperties(obj, props);
    } catch (err) {
      if (props && typeof props === 'object') {
        for (var key in props) {
          if (Object.prototype.hasOwnProperty.call(props, key)) {
            try {
              originalDefineProperty(obj, key, props[key]);
            } catch (e) {
              if (shouldIgnoreDefaultRedefine(key, e)) continue;
              throw e;
            }
          }
        }
        return obj;
      }
      throw err;
    }
  };

  if (originalReflectDefineProperty) {
    Reflect.defineProperty = function patchedReflectDefineProperty(obj, prop, attributes) {
      try {
        return originalReflectDefineProperty(obj, prop, attributes);
      } catch (err) {
        if (shouldIgnoreDefaultRedefine(prop, err)) {
          return true;
        }
        throw err;
      }
    };
  }
})();

// ✅ Polyfills for iOS Safari < 15.4 (structuredClone, Object.hasOwn, .at(), .findLast())
// Without these, the bundle crashes with "X is not a function" on older iPhones.
(function() {
  if (typeof structuredClone === 'undefined') {
    const cloneWithCycles = function cloneWithCycles(value, seen) {
      if (value === null || typeof value !== 'object') return value;

      if (seen.has(value)) return seen.get(value);

      if (value instanceof Date) return new Date(value.getTime());
      if (value instanceof RegExp) return new RegExp(value.source, value.flags);
      if (value instanceof ArrayBuffer) return value.slice(0);

      if (ArrayBuffer.isView(value)) {
        if (value instanceof DataView) {
          const clonedBuffer = cloneWithCycles(value.buffer, seen);
          return new DataView(clonedBuffer, value.byteOffset, value.byteLength);
        }
        return new value.constructor(value);
      }

      if (value instanceof Map) {
        const clonedMap = new Map();
        seen.set(value, clonedMap);
        value.forEach((mapValue, mapKey) => {
          clonedMap.set(cloneWithCycles(mapKey, seen), cloneWithCycles(mapValue, seen));
        });
        return clonedMap;
      }

      if (value instanceof Set) {
        const clonedSet = new Set();
        seen.set(value, clonedSet);
        value.forEach((setValue) => {
          clonedSet.add(cloneWithCycles(setValue, seen));
        });
        return clonedSet;
      }

      if (Array.isArray(value)) {
        const clonedArray = new Array(value.length);
        seen.set(value, clonedArray);
        for (let i = 0; i < value.length; i += 1) {
          clonedArray[i] = cloneWithCycles(value[i], seen);
        }
        return clonedArray;
      }

      const prototype = Object.getPrototypeOf(value);
      const clonedObject = Object.create(prototype);
      seen.set(value, clonedObject);

      for (const key of Reflect.ownKeys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor) continue;
        if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
          descriptor.value = cloneWithCycles(descriptor.value, seen);
        }
        Object.defineProperty(clonedObject, key, descriptor);
      }

      return clonedObject;
    };

    globalThis.structuredClone = function structuredClone(value) {
      return cloneWithCycles(value, new Map());
    };
  }

  if (typeof Object.hasOwn !== 'function') {
    Object.hasOwn = function hasOwn(obj, prop) {
      return Object.prototype.hasOwnProperty.call(obj, prop);
    };
  }

  if (typeof Array.prototype.at !== 'function') {
    Object.defineProperty(Array.prototype, 'at', {
      value: function at(n) {
        n = Math.trunc(n) || 0;
        if (n < 0) n += this.length;
        if (n < 0 || n >= this.length) return undefined;
        return this[n];
      },
      writable: true,
      configurable: true,
    });
  }

  if (typeof String.prototype.at !== 'function') {
    Object.defineProperty(String.prototype, 'at', {
      value: function at(n) {
        n = Math.trunc(n) || 0;
        if (n < 0) n += this.length;
        if (n < 0 || n >= this.length) return undefined;
        return this[n];
      },
      writable: true,
      configurable: true,
    });
  }

  if (typeof Array.prototype.findLast !== 'function') {
    Object.defineProperty(Array.prototype, 'findLast', {
      value: function findLast(predicate, thisArg) {
        for (var i = this.length - 1; i >= 0; i--) {
          if (predicate.call(thisArg, this[i], i, this)) return this[i];
        }
        return undefined;
      },
      writable: true,
      configurable: true,
    });
  }

  if (typeof Array.prototype.findLastIndex !== 'function') {
    Object.defineProperty(Array.prototype, 'findLastIndex', {
      value: function findLastIndex(predicate, thisArg) {
        for (var i = this.length - 1; i >= 0; i--) {
          if (predicate.call(thisArg, this[i], i, this)) return i;
        }
        return -1;
      },
      writable: true,
      configurable: true,
    });
  }
})();

// Import gesture handler at the very top for proper initialization
if (typeof navigator !== 'undefined' && navigator.product === 'ReactNative') {
  require('react-native-gesture-handler');
}

if (typeof globalThis !== 'undefined' && typeof globalThis._WORKLET === 'undefined') {
  globalThis._WORKLET = false;
}

if (
  typeof globalThis !== 'undefined' &&
  typeof globalThis._getAnimationTimestamp !== 'function'
) {
  globalThis._getAnimationTimestamp = () => {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  };
}

// Suppress noisy React Native Web AppRegistry startup banner.
// This banner is printed by react-native-web when NODE_ENV is not production/test.
// We filter only that specific message to keep other logs intact.
const originalInfo = console.info;
console.info = (...args) => {
  const first = args[0];
  if (typeof first === 'string' && first.startsWith('Running application "main" with appParams:')) {
    return;
  }
  return originalInfo(...args);
};

// Suppress known noisy RN Web warnings from third-party dependencies.
// Keep this filter narrow so other warnings are preserved.
const originalWarn = console.warn;
console.warn = (...args) => {
  const warningText = args
    .map((arg) => (typeof arg === 'string' ? arg : arg && typeof arg.message === 'string' ? arg.message : ''))
    .join(' ');

  const isMissingNativeAnimatedWarn = warningText.includes(
    'Animated: `useNativeDriver` is not supported because the native animated module is missing'
  );
  const isPointerEventsDeprecationWarn = warningText.includes(
    'props.pointerEvents is deprecated. Use style.pointerEvents'
  );

  if (isMissingNativeAnimatedWarn || isPointerEventsDeprecationWarn) {
    return;
  }

  return originalWarn(...args);
};

// Suppress FontFaceObserver timeout errors that often surface as
// `Uncaught (in promise) Error: 6000ms timeout exceeded` on web.
// We only prevent default for this specific known case.
// Additionally, patch FontFaceObserver to use a longer timeout and swallow its timeout rejection.
const patchFontFaceObserver = () => {
  import('fontfaceobserver')
    .then((mod) => {
      const FFO = mod && (mod.default || mod);
      const proto = FFO && FFO.prototype;
      if (!proto || proto.__patchedTimeout) return;
      const originalLoad = proto.load;
      proto.load = function patchedLoad(text, timeout) {
        const safeTimeout = typeof timeout === 'number' ? timeout : 20000;
        return originalLoad.call(this, text, safeTimeout).catch((err) => {
          if (err && typeof err.message === 'string' && err.message.includes('timeout exceeded')) {
            return undefined;
          }
          throw err;
        });
      };
      proto.__patchedTimeout = true;
      if (typeof globalThis !== 'undefined' && !globalThis.FontFaceObserver) {
        globalThis.FontFaceObserver = FFO;
      }
    })
    .catch(() => {
      // If fontfaceobserver is unavailable, skip patching.
    });
};

if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
  window.requestIdleCallback(patchFontFaceObserver, { timeout: 2000 });
} else {
  setTimeout(patchFontFaceObserver, 1);
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('error', (event) => {
    const message =
      typeof event?.message === 'string'
        ? event.message
        : event?.error && typeof event.error.message === 'string'
          ? event.error.message
          : '';

    const stack =
      event?.error && typeof event.error.stack === 'string'
        ? event.error.stack
        : '';

    const filename = typeof event?.filename === 'string' ? event.filename : '';

    const isFontObserverTimeout =
      message.includes('timeout exceeded') &&
      (stack.toLowerCase().includes('fontfaceobserver') ||
        filename.toLowerCase().includes('fontfaceobserver') ||
        message.toLowerCase().includes('fontfaceobserver'));

    if (isFontObserverTimeout) {
      event.preventDefault();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;

    const message =
      typeof reason === 'string'
        ? reason
        : reason && typeof reason.message === 'string'
          ? reason.message
          : '';

    const stack =
      reason && typeof reason.stack === 'string'
        ? reason.stack
        : '';

    const isFontObserverTimeout =
      message.includes('timeout exceeded') &&
      (stack.toLowerCase().includes('fontfaceobserver') ||
        message.toLowerCase().includes('fontfaceobserver'));

    if (isFontObserverTimeout) {
      event.preventDefault();
    }
  });
}

// #2239: каталог сохранённой не русской локали грузится ДО гидратации — иначе
// приложение монтируется по-русски, отправляет стартовые запросы и
// перемонтируется после загрузки каталога (подробно в i18n/bootLocale.web.ts).
// Без сохранённой локали и на native `prepareBootLocale` возвращает null —
// запуск синхронный, как раньше.
const startExpoRouter = () => {
  require('expo-router/entry');
};
let bootLocaleReady = null;
try {
  bootLocaleReady = require('./i18n/bootLocale').prepareBootLocale();
} catch {
  // Сбой подготовки локали не должен останавливать запуск: русский интерфейс.
  bootLocaleReady = null;
}
if (bootLocaleReady) {
  bootLocaleReady.then(startExpoRouter);
} else {
  startExpoRouter();
}
