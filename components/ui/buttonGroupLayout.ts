import { PixelRatio, Platform, type ViewStyle } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'

/**
 * Раскладка кнопки в ряду действий (`ui/ButtonGroup`, группа `ui/EmptyState`).
 *
 * Кнопки ряда делят его поровну, подпись переносится по словам. Слово при этом не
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

/**
 * Ширина знака полужирной подписи в долях кегля. Снято с настоящей кнопки (SF, 600,
 * 14 px; RU/BE/UK/PL/EN) и округлено вверх до 0,025: оценка слова шире настоящей на
 * 0,5–4 % (в среднем 2 %) и покрывает Roboto, который на тех же словах уже (139 против
 * 146 px у «Зарегистрироваться»). Ошибка вниз рвёт слово посередине, вверх — раньше
 * переносит кнопку: при запасе 5 % пара «Зарегистрироваться / Войти» уже не помещалась
 * в ряд 246 px. Незнакомый знак считается самым широким.
 */
const GLYPH_WIDTH_CLASSES: ReadonlyArray<readonly [number, string]> = [
  [0.275, 'ijlії'],
  [0.3, 'I'],
  [0.325, '\',./:;ІЇ’ʼ\u00A0'],
  [0.35, '!ł'],
  [0.4, 'ft'],
  [0.425, '()r'],
  [0.475, '-гґ'],
  [0.5, '1'],
  [0.525, 'т'],
  [0.55, '"?szśźżзь'],
  [0.575, 'JackvxyąćŁвкхэя'],
  [0.6, 'FLeoóęГаелсучъёєўҐ'],
  [0.625, '27EghnpquĘńЁЕбийноп–'],
  [0.65, '+35PTbdЎЗТУрц'],
  [0.675, '04689BRSZŚŹŻБРЬд'],
  [0.7, 'KVY«»ВКЯ'],
  [0.725, '&ACXĄĆАХЧ'],
  [0.75, 'DGNUŃЄЛСЪЭ'],
  [0.775, 'HOQÓИЙНП'],
  [0.8, 'ДОЦмфы'],
  [0.825, 'w'],
  [0.85, 'жю'],
  [0.875, 'Фш'],
  [0.9, 'MМщ—…'],
  [0.925, '@m'],
  [0.95, 'Ы'],
  [1, '%WШ'],
  [1.025, 'ЖЩ'],
  [1.05, 'Ю'],
];
const UNKNOWN_GLYPH_WIDTH = 1.2;

let glyphWidths: Map<string, number> | null = null;
const glyphWidth = (char: string): number => {
  if (!glyphWidths) {
    glyphWidths = new Map();
    for (const [width, chars] of GLYPH_WIDTH_CLASSES) for (const glyph of chars) glyphWidths.set(glyph, width);
  }
  return glyphWidths.get(char) ?? UNKNOWN_GLYPH_WIDTH;
};

const wordWidthRatio = (word: string): number => [...word].reduce((sum, char) => sum + glyphWidth(char), 0);

/**
 * Самое длинное неразрывное слово подписи. Делят только обычные пробелы и косая черта
 * (она остаётся в конце своего слова); неразрывный пробел строку не переносит, поэтому
 * слова по обе стороны от него считаются одним.
 */
const longestWordRatio = (label: string): number =>
  Math.max(...label.replace(/\//g, '/ ').split(/[ \t\r\n]+/).map(wordWidthRatio));

function estimateMinWidth(label: string, size: ButtonGroupItemSize, chrome: number): number {
  const word = Math.ceil(longestWordRatio(label) * BUTTON_SIZE_METRICS[size].fontSize * PixelRatio.getFontScale());
  return Math.min(BUTTON_GROUP_MAX_ITEM_WIDTH, word + WORD_SLACK + chrome);
}

/**
 * Пропсы кнопки, от которых зависит её ширина. Их читает сама функция, а не вызывающий:
 * так группа и заглушка не могут посчитать кнопку иначе, чем её рисует `ui/Button`.
 * Обёртка над кнопкой подпись группе не отдаёт — тогда `label` не строка.
 */
type ButtonGroupItemProps = { label?: unknown; icon?: unknown; trailingIcon?: unknown; variant?: unknown };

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
): ViewStyle {
  const label = typeof props.label === 'string' ? props.label : undefined;
  const hasIcon = Boolean(props.icon || props.trailingIcon);
  // Рамка 2 px вместо 1.
  const outlined = props.variant === 'outline' || props.variant === 'danger-outline';
  const compactPadding = ownsPadding && size === 'sm';
  const paddingHorizontal = compactPadding ? BUTTON_GROUP_ITEM_PADDING : BUTTON_SIZE_METRICS[size].paddingHorizontal;
  // Пол — область нажатия. В группе из четырёх и более действий он шире: ряд из
  // четырёх кнопок по одному слову на телефоне не читается, часть должна перенестись.
  const flexBasis = labelledCount >= 4 ? BUTTON_GROUP_MIN_ITEM_WIDTH : BUTTON_MIN_TARGET;
  const padding = compactPadding ? { paddingLeft: paddingHorizontal, paddingRight: paddingHorizontal } : null;
  if (Platform.OS === 'web') {
    // `DimensionValue` ключевого слова не знает; react-native-web отдаёт его в CSS как есть.
    return { flexBasis, minWidth: 'min-content' as unknown as number, ...padding };
  }
  const chrome = paddingHorizontal * 2 + (outlined ? OUTLINED_BORDER_CHROME : BORDER_CHROME) + (hasIcon ? ICON_SLOT_WIDTH : 0);
  const minWidth = label ? estimateMinWidth(label, size, chrome) : BUTTON_GROUP_MIN_ITEM_WIDTH;
  return { flexBasis, minWidth, ...padding };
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
