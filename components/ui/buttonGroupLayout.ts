import { PixelRatio } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'

/**
 * Минимальная ширина кнопки в ряду действий (`ui/ButtonGroup`, компактная заглушка
 * `ui/EmptyState`) — оценка ширины самого длинного слова подписи с полями и иконкой.
 *
 * Зачем оценка. Кнопки ряда делят его поровну (`flexBasis: 0`), а подпись переносится
 * по словам. Без нижней границы в узкой доле слово рвётся посередине («Зарегистри-
 * роваться» в трети ряда телефона); с границей «по всей подписи» (`flexBasis: 'auto'`)
 * две длинные подписи не помещаются в ряд и снова встают столбиком. Нужна граница
 * «не уже самого длинного слова» — `min-content`. В Yoga её нет, а измерять текст до
 * первого кадра нельзя (кадр до гидратации обязан совпасть с финальным), поэтому
 * ширина слова считается от числа знаков и системного масштаба шрифта (на web он 1). Оценка с запасом: ошибка в большую сторону
 * раньше переносит кнопку на следующую строку, в меньшую — рвёт слово.
 */
export const BUTTON_GROUP_MIN_ITEM_WIDTH = 96;
export const BUTTON_GROUP_MAX_ITEM_WIDTH = 240;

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

/** Самая толстая рамка кнопки (`outline`), с двух сторон. */
const BORDER_CHROME = 4;

/** Ширина знака полужирной подписи в долях кегля: обычные и широкие буквы («Маршруты» по средней рвалось). */
const CHAR_WIDTH_RATIO = 0.62;
const WIDE_CHAR_WIDTH_RATIO = 0.86;
const WIDE_CHAR = /[жмфшщыюmw…]/i;
/** Остаток погрешности: слова сплошь из «п», «о», «н» и заглавной буквы. */
const WORD_SLACK = 3;
/** Иконка 16–18 px, её правое поле и промежуток до подписи. */
const ICON_SLOT_WIDTH = 34;

const wordWidthRatio = (word: string): number =>
  [...word].reduce((sum, char) => sum + (WIDE_CHAR.test(char) ? WIDE_CHAR_WIDTH_RATIO : CHAR_WIDTH_RATIO), 0);

const longestWordRatio = (label: string): number =>
  Math.max(...label.split(/[\s\u00A0/]+/).map(wordWidthRatio));

export function estimateButtonMinWidth({
  label,
  size = 'sm',
  hasIcon = false,
}: {
  label?: string;
  size?: ButtonGroupItemSize;
  hasIcon?: boolean;
}): number {
  if (!label) return BUTTON_GROUP_MIN_ITEM_WIDTH;
  const { fontSize, paddingHorizontal } = BUTTON_SIZE_METRICS[size];
  const chrome = paddingHorizontal * 2 + BORDER_CHROME;
  const word = Math.ceil(longestWordRatio(label) * fontSize * PixelRatio.getFontScale()) + WORD_SLACK;
  const estimate = word + chrome + (hasIcon ? ICON_SLOT_WIDTH : 0);
  return Math.min(BUTTON_GROUP_MAX_ITEM_WIDTH, Math.max(BUTTON_GROUP_MIN_ITEM_WIDTH, estimate));
}
