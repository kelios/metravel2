/**
 * Константы для страницы путешествия
 * Централизация всех констант для улучшения поддерживаемости и производительности
 */

// ✅ ОПТИМИЗАЦИЯ: Адаптивные breakpoints
export const BREAKPOINTS = {
  MOBILE: 768,
  TABLET: 1024,
  DESKTOP: 1200,
  WIDE: 1600,
} as const;

// ✅ ОПТИМИЗАЦИЯ: Адаптивная ширина меню (обновлено для устранения скролла)
export const MENU_WIDTH = {
  MOBILE: '100%',
  TABLET: 320,    // было 300, увеличено для полного устранения скролла
  DESKTOP: 380,   // было 360, увеличено для длинных названий погоды
} as const;

// ✅ ОПТИМИЗАЦИЯ: Максимальная ширина контента
export const MAX_CONTENT_WIDTH = {
  DESCRIPTION: 760,
  MAIN: 1200,
  WIDE: 1440,
} as const;

// ✅ ОПТИМИЗАЦИЯ: Адаптивные горизонтальные отступы
export const CONTENT_PADDING = {
  MOBILE: 16,
  TABLET: 32,
  DESKTOP: 48,
  WIDE: 64,
  ULTRA_WIDE: 80,
} as const;
