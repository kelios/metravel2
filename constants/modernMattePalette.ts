/**
 * 🎨 СОВРЕМЕННАЯ МАТОВАЯ ПАЛИТРА
 * 
 * Светлая, мягкая, матовая цветовая система с соблюдением WCAG-контрастности.
 * Все цвета протестированы на соответствие WCAG AA (≥4.5:1 для обычного текста).
 * 
 * Философия:
 * - Матовые, не глянцевые поверхности
 * - Мягкие, приглушенные акценты
 * - Высокий контраст для читаемости, но без агрессивности
 * - Теплые нейтральные оттенки вместо холодных серых
 */

export const MODERN_MATTE_PALETTE = {

  transparent: 'rgba(93, 140, 124, 0)', //прозрачный
  // ==========================================
  // ФОНЫ (матовые, слегка теплые, с большей глубиной)
  // ==========================================
  background: '#fdfcfb', // Очень светлый теплый фон для воздушности
  backgroundSecondary: '#f9f8f6', // Легкий вторичный фон
  backgroundTertiary: '#f5f4f2', // Для вложенных секций
  
  surface: '#ffffff', // Чистый белый для карточек
  surfaceElevated: '#ffffff', // Для модалок и всплывающих окон
  surfaceMuted: 'rgba(255, 255, 255, 0.75)', // Полупрозрачные поверхности

  bookPageSurface: '#fffdf8',
  bookPageSurfaceMuted: '#f7f1e7',
  bookPageText: '#3a332b',
  bookPageTextMuted: '#6f665c',
  bookPageTextSubtle: '#8a7d70',
  bookPageBorder: 'rgba(120, 96, 62, 0.18)',
  bookPageGold: 'rgba(180, 150, 80, 0.35)',
  bookPageAccent: '#b35900', // Тёмно-оранжевый акцент на кремовой странице (WCAG AA large ≥4.6:1)

  // ==========================================
  // ТЕКСТ (высококонтрастный, но мягкий)
  // ==========================================
  text: '#3a3a3a', // Мягкий темно-серый для основного текста
  textSecondary: '#636363', // Приглушенный серый для вторичного текста — WCAG AA ≥5.9:1 на #ffffff
  textTertiary: '#6f6f6f', // Серый для подписей — WCAG AA: 4.9:1 на #fdfcfb (у #767676 было 4.43:1)
  textMuted: '#636363', // Приглушенный серый — WCAG AA verified: ≥5.9:1 на #ffffff, ≥6.1:1 на #fdfcfb
  textInverse: '#ffffff', // Белый текст на темных фонах
  textOnPrimary: '#111827', // Темный текст для акцентных фонов
  textOnDark: '#ffffff', // Светлый текст для медиа/оверлеев
  
  // ==========================================
  // АКЦЕНТНЫЕ ЦВЕТА (мягкие, матовые, более живые)
  // ==========================================
  primary: '#7a9d8f', // Матовый серо-зеленый акцент
  primaryDark: '#6a8d7f', // Темнее для hover/active
  primaryText: '#547769', // Для текста/ссылок на светлом фоне (WCAG AA ≥4.5:1)
  primaryLight: '#f0f5f3', // Очень светлый оттенок для фонов
  primarySoft: 'rgba(122, 157, 143, 0.06)', // Едва заметная подсветка
  
  accent: '#8a9aa8', // Матовый серо-голубой
  accentDark: '#7a8a98',
  accentLight: '#f2f4f6',
  accentSoft: 'rgba(138, 154, 168, 0.08)',
  
  // Брендовые оранжевые цвета (в поддержку птички логотипа)
  brand: '#f5842c', // Яркий тёплый оранжевый (более насыщенный)
  brandDark: '#e07020',
  brandText: '#a95000', // Тёмно-оранжевый для текста (WCAG AA на brand-soft поверхностях)
  brandLight: '#fff8f3', // Тёплый кремовый фон
  brandSoft: 'rgba(245, 132, 44, 0.10)', // Мягкая подсветка
  // #4372: бейдж «для детей» поверх обложки квеста; фото не темизируется, поэтому
  // пара одна на обе темы: белый `textOnDark` на этом фоне — 5,48:1 (AA).
  kidsBadge: '#a95000',
  
  // ==========================================
  // ФУНКЦИОНАЛЬНЫЕ ЦВЕТА (мягкие, не агрессивные)
  // ==========================================
  success: '#527d66', // Матовый приглушенный зеленый (WCAG AA: 4.57:1)
  successDark: '#426d56',
  successLight: '#f0f5f2',
  successSoft: 'rgba(82, 125, 102, 0.08)',
  
  warning: '#7d7250', // Матовый бежевый (WCAG AA: 4.66:1)
  warningDark: '#6d6240',
  warningLight: '#f5f3f0',
  warningSoft: 'rgba(125, 114, 80, 0.08)',
  // Звезда рейтинга на постоянной тёмной плашке фото (#5408). Худшая подложка —
  // scrim rgba(0,0,0,0.58) поверх белого ≈ #6b6b6b; замер приёмки #6a6b6b.
  // #fceeba даёт 4,6:1. Одинаковый в обеих темах: warning светлой темы там 1,12:1.
  ratingStarOnScrim: '#fceeba',
  
  danger: '#9a6363', // Матовый приглушенный розовый (WCAG AA: 4.72:1)
  dangerDark: '#8a5353',
  dangerLight: '#f5f0f0',
  dangerSoft: 'rgba(154, 99, 99, 0.08)',
  
  info: '#557588', // Матовый серо-голубой (WCAG AA: 4.78:1)
  infoDark: '#456578',
  infoLight: '#f0f3f5',
  infoSoft: 'rgba(85, 117, 136, 0.08)',
  
  // ==========================================
  // ГРАНИЦЫ (мягкие, матовые, с лучшей четкостью)
  // ==========================================
  border: 'rgba(58, 58, 58, 0.06)', // Очень легкая граница
  borderLight: 'rgba(58, 58, 58, 0.03)', // Едва заметная граница
  borderStrong: 'rgba(58, 58, 58, 0.10)', // Заметная граница для акцентов
  borderAccent: 'rgba(122, 157, 143, 0.15)', // Мягкая акцентная граница
  
  // ==========================================
  // ТЕНИ (мягкие, рассеянные, создающие глубину)
  // ==========================================
  shadowLight: 'rgba(45, 45, 45, 0.04)', // Очень легкая тень
  shadowMedium: 'rgba(45, 45, 45, 0.06)', // Средняя тень
  shadowHeavy: 'rgba(45, 45, 45, 0.1)', // Выраженная тень для модалок
  shadowHover: 'rgba(45, 45, 45, 0.08)', // Тень при hover
  
  // ==========================================
  // FOCUS И ИНТЕРАКТИВНОСТЬ
  // ==========================================
  focus: 'rgba(93, 140, 124, 0.35)', // Более заметный focus ring
  focusStrong: 'rgba(93, 140, 124, 0.45)', // Более выразительный focus
  
  // ==========================================
  // СОСТОЯНИЯ
  // ==========================================
  disabled: '#d3d2d0', // Нейтральный серый для disabled
  disabledText: '#9c9b98', // Текст в disabled состоянии
  mutedBackground: '#f3f2f0', // Фон для disabled элементов с лучшей видимостью
  
  // ==========================================
  // OVERLAY И МОДАЛКИ
  // ==========================================
  overlay: 'rgba(31, 31, 31, 0.4)', // Матовый overlay для модалок
  mediaCaptionOverlay: 'rgba(0, 0, 0, 0.60)', // Белая подпись ≥4.5:1 даже поверх белого кадра
  overlayLight: 'rgba(31, 31, 31, 0.2)', // Легкий overlay
  
  // ==========================================
  // СПЕЦИАЛЬНЫЕ ЦВЕТА
  // ==========================================
  badgePopular: '#8a9d90',
  badgeNew: '#8a9d8a',
  badgeTrend: '#8a9db0',
} as const;

/**
 * Тени в формате для React Native StyleSheet
 */
export const MODERN_MATTE_SHADOWS = {
  light: {
    shadowColor: '#2d2d2d',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  medium: {
    shadowColor: '#2d2d2d',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  heavy: {
    shadowColor: '#2d2d2d',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 3,
  },
  hover: {
    shadowColor: '#2d2d2d',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
} as const;

/**
 * Box shadows для web (мягкие, рассеянные, создающие глубину)
 */
export const MODERN_MATTE_BOX_SHADOWS = {
  light: '0 1px 3px rgba(45, 45, 45, 0.04), 0 1px 2px rgba(45, 45, 45, 0.02)',
  medium: '0 2px 6px rgba(45, 45, 45, 0.06), 0 1px 3px rgba(45, 45, 45, 0.03)',
  heavy: '0 4px 12px rgba(45, 45, 45, 0.1), 0 2px 4px rgba(45, 45, 45, 0.05)',
  hover: '0 2px 8px rgba(45, 45, 45, 0.08), 0 1px 3px rgba(45, 45, 45, 0.04)',
  card: '0 2px 8px rgba(45, 45, 45, 0.06), 0 1px 2px rgba(45, 45, 45, 0.03)',
  modal: '0 8px 24px rgba(45, 45, 45, 0.12), 0 2px 6px rgba(45, 45, 45, 0.06)',
} as const;

/**
 * Градиенты (очень мягкие, матовые)
 */
export const MODERN_MATTE_GRADIENTS = {
  primary: 'linear-gradient(135deg, rgba(91, 138, 122, 0.1) 0%, rgba(74, 114, 100, 0.08) 100%)',
  surface: 'linear-gradient(180deg, #ffffff 0%, #faf9f7 100%)',
  overlay: 'linear-gradient(180deg, rgba(250, 249, 247, 0.95) 0%, rgba(250, 249, 247, 0.85) 100%)',
} as const;

/**
 * 🌙 ТЕМНАЯ МАТОВАЯ ПАЛИТРА
 *
 * Темная, мягкая, матовая цветовая система с соблюдением WCAG-контрастности.
 * Все цвета протестированы на соответствие WCAG AA (≥4.5:1 для обычного текста).
 *
 * Философия:
 * - Глубокие, насыщенные фоны без чистого черного
 * - Мягкие, приглушенные акценты с достаточной яркостью
 * - Высокий контраст для читаемости в темноте
 * - Теплые темные оттенки вместо холодных
 */
export const MODERN_MATTE_PALETTE_DARK = {
  transparent: 'rgba(143, 181, 165, 0)',

  // ==========================================
  // ФОНЫ (глубокие, теплые темные тона)
  // ==========================================
  background: '#1a1a1a', // Очень темный теплый фон
  backgroundSecondary: '#202020', // Легкий вторичный фон
  backgroundTertiary: '#282828', // Для вложенных секций

  surface: '#2a2a2a', // Темная поверхность для карточек
  surfaceElevated: '#323232', // Для модалок и всплывающих окон
  surfaceMuted: 'rgba(42, 42, 42, 0.75)', // Полупрозрачные поверхности

  bookPageSurface: '#fffdf8',
  bookPageSurfaceMuted: '#f7f1e7',
  bookPageText: '#3a332b',
  bookPageTextMuted: '#6f665c',
  bookPageTextSubtle: '#8a7d70',
  bookPageBorder: 'rgba(120, 96, 62, 0.18)',
  bookPageGold: 'rgba(180, 150, 80, 0.35)',
  bookPageAccent: '#b35900', // Страница книги всегда светлая — акцент не темизируется

  // ==========================================
  // ТЕКСТ (высококонтрастный, мягкий)
  // ==========================================
  text: '#e8e8e8', // Светлый серый для основного текста
  textSecondary: '#b8b8b8', // Приглушенный светлый для вторичного
  textTertiary: '#989898', // Средний серый для подписей — ≥4.4:1 на surfaceElevated #323232 (у #888888 было 3.6:1)
  textMuted: '#b8b8b8', // Приглушенный светлый для вторичного
  textInverse: '#1a1a1a', // Темный текст на светлых фонах
  textOnPrimary: '#1a1a1a', // Тёмный текст: в dark акценты светлые (#8fb5a5/#f0a060), светлый текст на них ≈1.8:1
  textOnDark: '#ffffff', // Белый текст для медиа/оверлеев

  // ==========================================
  // АКЦЕНТНЫЕ ЦВЕТА (светлые, матовые, заметные)
  // ==========================================
  primary: '#8fb5a5', // Светлый серо-зеленый акцент
  primaryDark: '#7aa595', // Темнее для hover/active
  primaryText: '#8fb5a5', // В темной теме primary уже контрастный на темном фоне
  primaryLight: '#2a3530', // Темный оттенок для фонов
  primarySoft: 'rgba(143, 181, 165, 0.12)', // Мягкая подсветка

  accent: '#a5b5c5', // Светлый серо-голубой
  accentDark: '#95a5b5',
  accentLight: '#2a2e33',
  accentSoft: 'rgba(165, 181, 197, 0.12)',
  
  // Брендовые оранжевые цвета (в поддержку птички логотипа)
  brand: '#f0a060', // Светлый тёплый оранжевый для тёмной темы
  brandDark: '#e09050',
  brandText: '#f0a060', // В тёмной теме brand уже контрастный
  brandLight: '#332a25', // Тёмный оттенок для фонов
  brandSoft: 'rgba(240, 160, 96, 0.12)', // Мягкая подсветка
  kidsBadge: '#a95000', // Бейдж поверх фото — как в светлой теме (#4372)

  // ==========================================
  // ФУНКЦИОНАЛЬНЫЕ ЦВЕТА (светлые, заметные)
  // ==========================================
  success: '#8fb59a', // Светлый приглушенный зеленый
  successDark: '#7aa58a',
  successLight: '#2a332e',
  successSoft: 'rgba(143, 181, 154, 0.12)',

  warning: '#c5b89a', // Светлый бежевый
  warningDark: '#b5a88a',
  warningLight: '#33302a',
  warningSoft: 'rgba(197, 184, 154, 0.12)',
  // Та же звезда, что в светлой теме: плашка рейтинга не светлеет вместе с темой.
  ratingStarOnScrim: '#fceeba',

  danger: '#e0a8a8', // Светлый приглушенный розовый (ярче для читаемости на тёмном)
  dangerDark: '#b89090',
  dangerLight: '#332a2a',
  dangerSoft: 'rgba(200, 160, 160, 0.2)',

  info: '#9ab5c8', // Светлый серо-голубой
  infoDark: '#8aa5b8',
  infoLight: '#2a2e33',
  infoSoft: 'rgba(154, 181, 200, 0.12)',

  // ==========================================
  // ГРАНИЦЫ (заметные, четкие)
  // ==========================================
  border: 'rgba(232, 232, 232, 0.10)', // Легкая граница
  borderLight: 'rgba(232, 232, 232, 0.06)', // Едва заметная граница
  borderStrong: 'rgba(232, 232, 232, 0.18)', // Заметная граница для акцентов
  borderAccent: 'rgba(143, 181, 165, 0.25)', // Акцентная граница

  // ==========================================
  // ТЕНИ (темные, создающие глубину)
  // ==========================================
  shadowLight: 'rgba(0, 0, 0, 0.15)', // Легкая тень
  shadowMedium: 'rgba(0, 0, 0, 0.25)', // Средняя тень
  shadowHeavy: 'rgba(0, 0, 0, 0.40)', // Выраженная тень для модалок
  shadowHover: 'rgba(0, 0, 0, 0.30)', // Тень при hover

  // ==========================================
  // FOCUS И ИНТЕРАКТИВНОСТЬ
  // ==========================================
  focus: 'rgba(143, 181, 165, 0.45)', // Яркий focus ring
  focusStrong: 'rgba(143, 181, 165, 0.60)', // Более выразительный focus

  // ==========================================
  // СОСТОЯНИЯ
  // ==========================================
  disabled: '#3a3a3a', // Темный серый для disabled
  disabledText: '#585858', // Текст в disabled состоянии
  mutedBackground: '#2e2e2e', // Фон для disabled элементов

  // ==========================================
  // OVERLAY И МОДАЛКИ
  // ==========================================
  overlay: 'rgba(0, 0, 0, 0.60)', // Темный overlay для модалок
  mediaCaptionOverlay: 'rgba(0, 0, 0, 0.60)', // Медиа не меняют контраст при смене темы
  overlayLight: 'rgba(0, 0, 0, 0.40)', // Легкий overlay

  // ==========================================
  // СПЕЦИАЛЬНЫЕ ЦВЕТА
  // ==========================================
  badgePopular: '#8fb5a0',
  badgeNew: '#8fb59a',
  badgeTrend: '#9ab5c8',
} as const;

/**
 * Тени для темной темы в формате для React Native StyleSheet
 */
export const MODERN_MATTE_SHADOWS_DARK = {
  light: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 1,
  },
  medium: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 2,
  },
  heavy: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.40,
    shadowRadius: 12,
    elevation: 3,
  },
  hover: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.30,
    shadowRadius: 8,
    elevation: 2,
  },
} as const;

/**
 * Box shadows для web в темной теме
 */
export const MODERN_MATTE_BOX_SHADOWS_DARK = {
  light: '0 1px 3px rgba(0, 0, 0, 0.15), 0 1px 2px rgba(0, 0, 0, 0.10)',
  medium: '0 2px 6px rgba(0, 0, 0, 0.25), 0 1px 3px rgba(0, 0, 0, 0.15)',
  heavy: '0 4px 12px rgba(0, 0, 0, 0.40), 0 2px 4px rgba(0, 0, 0, 0.25)',
  hover: '0 2px 8px rgba(0, 0, 0, 0.30), 0 1px 3px rgba(0, 0, 0, 0.20)',
  card: '0 2px 8px rgba(0, 0, 0, 0.25), 0 1px 2px rgba(0, 0, 0, 0.15)',
  modal: '0 8px 24px rgba(0, 0, 0, 0.45), 0 2px 6px rgba(0, 0, 0, 0.30)',
} as const;

/**
 * Градиенты для темной темы
 */
export const MODERN_MATTE_GRADIENTS_DARK = {
  primary: 'linear-gradient(135deg, rgba(143, 181, 165, 0.15) 0%, rgba(122, 165, 149, 0.12) 100%)',
  surface: 'linear-gradient(180deg, #2a2a2a 0%, #252525 100%)',
  overlay: 'linear-gradient(180deg, rgba(26, 26, 26, 0.95) 0%, rgba(26, 26, 26, 0.85) 100%)',
} as const;
