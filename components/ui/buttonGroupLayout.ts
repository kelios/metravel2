import { PixelRatio, Platform, StyleSheet, type TextStyle, type ViewStyle } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { buttonLabelGlyphWidth } from '@/constants/buttonLabelGlyphWidths'

/**
 * Раскладка кнопки в ряду действий (`ui/ButtonGroup`, группа `ui/EmptyState`).
 *
 * Кнопки получают долю по подписи и делят поровну оставшееся место. Слово при этом не
 * рвётся: кнопка не бывает уже самого длинного слова своей подписи. Когда сумма таких
 * минимумов с зазорами больше ряда, лишняя кнопка переносится на следующую строку
 * целиком — это решает `max(flexBasis, minWidth)` и в CSS, и в Yoga.
 *
 * - web: `minWidth: min-content` — точную ширину слова с полями и иконкой считает
 *   браузер. Это константа стиля: первый кадр до гидратации совпадает с финальным;
 * - native: в Yoga `min-content` нет, а измерять текст до первого кадра нельзя, поэтому
 *   ширина слова считается по таблице ширин знаков системного шрифта.
 *
 * Оценка по общему коэффициенту на знак (#5313, первый заход) завышала ширину на
 * 8–14 %: «Зарегистрироваться» получало 188 px при настоящих 173, пара с «Войти» не
 * помещалась в ряд телефона и вставала столбиком.
 */
export const BUTTON_GROUP_MAX_ITEM_WIDTH = 240;
/** Пол ширины кнопки в группе из четырёх и более действий и у обёртки без известной подписи. */
export const BUTTON_GROUP_MIN_ITEM_WIDTH = 96;
/**
 * iOS «Жирный текст»: системный шрифт шире полужирного 600, по которому снята таблица.
 * Замер гейта квеста — «Зарегистрироваться» 153 → 155 pt (#5345). 2 % покрывает замер
 * и не действует при обычном начертании.
 */
export const IOS_BOLD_TEXT_WIDTH_FACTOR = 1.02;
/** Область нажатия кнопки: 44 (HIG, web), 48dp на Android (Material 3). */
export const BUTTON_MIN_TARGET = Platform.OS === 'android' ? 48 : 44;
/**
 * Боковое поле кнопки `sm`, когда она делит ряд с соседями. Ряд делится поровну, поэтому
 * поле заметно, только когда слово упирается в край; пара кнопок выигрывает 16 px —
 * столько не хватало «Зарегистрироваться / Войти» в карточке на телефоне 320.
 */
const BUTTON_GROUP_ITEM_PADDING = DESIGN_TOKENS.spacing.xs;

type ButtonGroupItemSize = 'sm' | 'md' | 'lg';

/**
 * Размеры кнопки по шкале `sm` / `md` / `lg` — единственный источник: отсюда их берёт сам
 * `ui/Button` (поля и кегль подписи), поэтому оценка ширины не может разойтись с кнопкой.
 * Модуль намеренно импортирован из `ui/Button`: он едет в одном чанке с кнопкой и не
 * добавляет странице отдельного JS-запроса (страж бюджета считает запросы).
 */
export const BUTTON_SIZE_METRICS: Record<ButtonGroupItemSize, { fontSize: number; paddingHorizontal: number }> = {
  sm: { fontSize: DESIGN_TOKENS.typography.sizes.sm, paddingHorizontal: DESIGN_TOKENS.spacing.sm },
  md: { fontSize: DESIGN_TOKENS.typography.sizes.md, paddingHorizontal: DESIGN_TOKENS.spacing.lg },
  lg: { fontSize: DESIGN_TOKENS.typography.sizes.md, paddingHorizontal: DESIGN_TOKENS.spacing.xl },
};

/** Рамка кнопки с двух сторон: 1 px у всех вариантов, 2 px у `outline` и `danger-outline`. */
const BORDER_CHROME = 2;
const OUTLINED_BORDER_CHROME = 4;
/** Иконка 16–18 px, её поле и промежуток до подписи — как у настоящей кнопки на web. */
const ICON_SLOT_WIDTH = 34;
/** Округление ширины слова и долей пикселя при раскладке. */
const WORD_SLACK = 2;

const wordWidthRatio = (word: string): number => [...word].reduce((sum, char) => sum + buttonLabelGlyphWidth(char), 0);

const labelWidthRatio = (label: string): number => [...label].reduce((sum, char) => sum + buttonLabelGlyphWidth(char), 0);

/**
 * Самое длинное неразрывное слово подписи. Делят только обычные пробелы и косая черта
 * (она остаётся в конце своего слова); неразрывный пробел строку не переносит, поэтому
 * слова по обе стороны от него считаются одним.
 */
const longestWordRatio = (label: string): number =>
  Math.max(...label.replace(/\//g, '/ ').split(/[ \t\r\n]+/).map(wordWidthRatio));

// A compact pair must fit two actual lines. The ordinary space has the
// same advance as NBSP, the space included in our system glyph calibration.
const twoLineWidthRatio = (label: string): number => {
  const words = label.trim().split(/[ \t\r\n]+/).map(wordWidthRatio);
  const space = buttonLabelGlyphWidth('\u00a0');
  const total = words.reduce((sum, width) => sum + width, 0) + space * (words.length - 1);
  let best = total;
  let left = 0;
  for (const word of words) {
    left += word;
    best = Math.min(best, Math.max(left, total - left - space));
    left += space;
  }
  return best;
};

function estimateMinWidth(label: string, fontSize: number, chrome: number, fontScale: number): number {
  const word = Math.ceil(longestWordRatio(label) * fontSize * fontScale);
  return Math.min(BUTTON_GROUP_MAX_ITEM_WIDTH, word + WORD_SLACK + chrome);
}

function nativeFontScale(boldText: boolean): number {
  const bold = boldText && Platform.OS === 'ios' ? IOS_BOLD_TEXT_WIDTH_FACTOR : 1;
  return PixelRatio.getFontScale() * bold;
}

/**
 * Пропсы кнопки, от которых зависит её ширина. Их читает сама функция, а не вызывающий:
 * так группа и заглушка не могут посчитать кнопку иначе, чем её рисует `ui/Button`.
 * Обёртка без пропа `label` передаёт подпись через `groupLabel` (и кегль через
 * `groupFontSize`, если он не равен шкале кнопки). Без обоих полей пол — 96.
 */
type ButtonGroupItemProps = {
  label?: unknown;
  labelStyle?: unknown;
  groupLabel?: unknown;
  groupFontSize?: unknown;
  icon?: unknown;
  trailingIcon?: unknown;
  variant?: unknown;
};

/**
 * Стиль кнопки, делящей ряд с соседями: пол ширины, нижняя граница по самому длинному
 * слову и поля. Поля и оценку ширины возвращает одна функция — разойтись они не могут.
 *
 * @param labelledCount сколько в группе кнопок с подписью (иконочные не считаются)
 * @param ownsPadding `true` только для самой `ui/Button`: обёртке группа поля не навязывает
 */
export function buttonGroupItemStyle(
  props: ButtonGroupItemProps,
  labelledCount: number,
  ownsPadding: boolean,
  size: ButtonGroupItemSize = 'sm',
  boldText = false,
): ViewStyle {
  const label = typeof props.label === 'string' ? props.label : undefined;
  const wrappedLabel = label ? undefined : (typeof props.groupLabel === 'string' ? props.groupLabel : undefined);
  const caption = label ?? wrappedLabel;
  const captionFontSize = wrappedLabel && typeof props.groupFontSize === 'number' && props.groupFontSize > 0
    ? props.groupFontSize
    : BUTTON_SIZE_METRICS[size].fontSize;
  const hasIcon = Boolean(props.icon || props.trailingIcon);
  // Рамка 2 px вместо 1.
  const outlined = props.variant === 'outline' || props.variant === 'danger-outline';
  const compactPadding = ownsPadding && size === 'sm';
  const compactPair = compactPadding && labelledCount === 2 && !hasIcon && label &&
    StyleSheet.flatten(props.labelStyle as TextStyle)?.fontSize === DESIGN_TOKENS.typography.sizes.xs;
  const paddingHorizontal = compactPair ? DESIGN_TOKENS.spacing.xxs : compactPadding ? BUTTON_GROUP_ITEM_PADDING : BUTTON_SIZE_METRICS[size].paddingHorizontal;
  // Пол — область нажатия. В группе из четырёх и более действий он шире: ряд из
  // четырёх кнопок по одному слову на телефоне не читается, часть должна перенестись.
  const flexFloor = labelledCount >= 4 ? BUTTON_GROUP_MIN_ITEM_WIDTH : BUTTON_MIN_TARGET;
  const padding = compactPadding ? { paddingLeft: paddingHorizontal, paddingRight: paddingHorizontal } : null;
  const chrome = paddingHorizontal * 2 + (outlined ? OUTLINED_BORDER_CHROME : BORDER_CHROME) + (hasIcon ? ICON_SLOT_WIDTH : 0);
  if (compactPair && label) {
    const scale = Platform.OS === 'web' ? PixelRatio.getFontScale() : nativeFontScale(boldText);
    const font = DESIGN_TOKENS.typography.sizes.xs;
    return {
      flexBasis: Math.min(BUTTON_GROUP_MAX_ITEM_WIDTH, Math.max(flexFloor,
        Math.ceil(twoLineWidthRatio(label) * font * scale) + chrome + WORD_SLACK)),
      minWidth: Platform.OS === 'web' ? 'min-content' as unknown as number : estimateMinWidth(label, font, chrome, scale),
      ...padding,
    };
  }
  if (Platform.OS === 'web') {
    // #5348 is web-only. Preserve the existing web row fit while actual
    // two-line browser geometry is verified; do not apply this basis to native.
    const twoLineBasis = label
      ? Math.min(BUTTON_GROUP_MAX_ITEM_WIDTH, Math.max(
        flexFloor,
        Math.ceil(Math.max(longestWordRatio(label), labelWidthRatio(label) / 2) * BUTTON_SIZE_METRICS[size].fontSize * PixelRatio.getFontScale())
          + paddingHorizontal * 2,
      ))
      : flexFloor;
    // Wrapper links can wrap their text but must keep the web touch target.
    return {
      flexBasis: twoLineBasis,
      minWidth: (label ? 'min-content' : BUTTON_MIN_TARGET) as unknown as number,
      ...padding,
    };
  }
  // Preserve the original native row basis; #5345 only improves its word minimum.
  const minWidth = caption
    ? estimateMinWidth(caption, captionFontSize, chrome, nativeFontScale(boldText))
    : BUTTON_GROUP_MIN_ITEM_WIDTH;
  return { flexBasis: flexFloor, minWidth, ...padding };
}

/**
 * Та же кнопка ряда для реестра critical CSS (`utils/breakpointLayout`, группа
 * `ui/EmptyState`): узко — доля ряда с полями группы (нижнюю границу по слову добавляет
 * `buttonGroupItemStyle` при рендере), широко — по ширине подписи с полями шкалы `sm`.
 * Набор ключей в обоих вариантах один: до гидратации desktop получает узкий inline-стиль,
 * и вернуть ему ширину и поля может только правило critical CSS.
 */
export const BUTTON_GROUP_ITEM_BREAKPOINTS = {
  narrow: {
    flexGrow: 1, flexShrink: 1, flexBasis: BUTTON_MIN_TARGET, minWidth: BUTTON_MIN_TARGET,
    paddingLeft: BUTTON_GROUP_ITEM_PADDING, paddingRight: BUTTON_GROUP_ITEM_PADDING,
  },
  wide: {
    flexGrow: 0, flexShrink: 1, flexBasis: 'auto', minWidth: 0,
    paddingLeft: BUTTON_SIZE_METRICS.sm.paddingHorizontal, paddingRight: BUTTON_SIZE_METRICS.sm.paddingHorizontal,
  },
} as const;
