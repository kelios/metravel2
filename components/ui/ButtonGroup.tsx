import React, { Children, Fragment, cloneElement, isValidElement, memo, useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Dimensions, PixelRatio, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import Button, { type ButtonProps } from '@/components/ui/Button';
import IconButton from '@/components/ui/IconButton';
import { BUTTON_GROUP_MAX_ITEM_WIDTH, buttonGroupItemStyle } from '@/components/ui/buttonGroupLayout';
import { DESIGN_TOKENS } from '@/constants/designSystem';

type ButtonGroupAlign = 'start' | 'center' | 'end';

type ButtonGroupProps = {
  /** Кнопки группы: `ui/Button` и `ui/IconButton`. Условные (`cond && <Button/>`) и фрагменты допустимы. */
  children: React.ReactNode;
  /**
   * Кнопки делят ряд поровну (по умолчанию), но каждая не шире
   * `BUTTON_GROUP_MAX_ITEM_WIDTH` и не уже самого длинного слова своей подписи: на
   * телефоне две кнопки занимают строку целиком, на широком экране не превращаются
   * в полосы. `false` — строго по ширине подписи, с обычными полями кнопки.
   */
  fill?: boolean;
  /** Куда прижата группа, когда кнопки не заполняют ряд. По умолчанию — к началу. */
  align?: ButtonGroupAlign;
  /** Размер кнопок без собственного `size`. По умолчанию компактный `sm`. */
  size?: ButtonProps['size'];
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Ряд действий с подписями — единственная раскладка группы из двух и более кнопок.
 *
 * Правило одно для mobile web, Android, iPhone и desktop: кнопки стоят в ОДИН ряд
 * и компактны, а не столбиком во всю ширину. Столбик из двух-трёх кнопок по 48dp
 * съедал первый экран телефона и выглядел тяжелее содержимого, к которому относится.
 *
 * - ряд не зависит от ширины вьюпорта, поэтому первый кадр до гидратации совпадает
 *   с финальным и группа не перекладывается (нет сдвига раскладки);
 * - кнопки делят ряд поровну, длинная подпись переносится на вторую строку по
 *   границе слов, соседние кнопки выравниваются по высоте; многоточия нет;
 * - слово не рвётся: кнопка не бывает уже самого длинного слова своей подписи
 *   (`buttonGroupLayout.ts`: на web — `min-content`, на native — расчёт по ширинам
 *   знаков). Пока самые длинные слова помещаются в ряд, кнопки стоят рядом; не
 *   помещаются — лишняя кнопка переносится на следующую строку целиком. Граница
 *   «по всей подписи» (`flexBasis: 'auto'`) не годится: две длинные подписи не
 *   помещались в ряд и вставали столбиком;
 * - кнопка `sm` в заполняющей группе получает боковые поля 8 вместо 12: пара
 *   выигрывает 16 px ширины ряда. `labelNumberOfLines={1}` у кнопки группы не ставят —
 *   на web её минимальной шириной становится вся подпись;
 * - иконочная кнопка (`iconOnly` или `ui/IconButton`) сохраняет свой размер 44/48
 *   и не растягивается: «Сохранить» + «⋯» — одна широкая кнопка и квадрат рядом;
 * - высота области нажатия остаётся 44/48dp — компактность даёт ряд, доля ширины
 *   и размер `sm`, а не уменьшение тач-таргета.
 *
 * Группа занимает всю ширину родителя-столбца (`alignSelf: 'stretch'`), даже если тот
 * центрирует детей: доли ряда считаются от известной ширины. Внутри чужого РЯДА
 * (группа рядом с другим элементом) своей ширины у группы нет — дай ей `flexGrow` в
 * `style` либо поставь `fill={false}`.
 *
 * Ребёнок-обёртка над кнопкой получает раскладку через свой проп `style`; `size` и
 * снятие `fullWidth` группа передаёт только самой `ui/Button`. Подпись обёртки без
 * пропа `label` — `groupLabel` (кегль, если не шкала кнопки, — `groupFontSize`):
 * на native нижняя граница считается по слову, масштабу и iOS «Жирный текст».
 *
 * Порядок кнопок задаёт вызывающий: второстепенное действие слева, главное справа.
 * Гейт — `npm run guard:button-groups`: соседние `<Button>` вне группы не проходят.
 */
export { BUTTON_GROUP_MAX_ITEM_WIDTH, BUTTON_GROUP_MIN_ITEM_WIDTH } from '@/components/ui/buttonGroupLayout';

function isIconOnlyChild(child: React.ReactElement<Record<string, unknown>>): boolean {
  return child.type === IconButton || child.props.iconOnly === true;
}

type GroupItem = React.ReactElement<Record<string, unknown>>;

/**
 * Кнопки группы без пустых веток; фрагмент (`cond && <>…</>`) раскрывается в своих детей.
 * `Children.toArray` нумерует ключи внутри каждого фрагмента заново, поэтому ключ
 * фрагмента входит в ключ ребёнка — иначе он совпал бы с соседом фрагмента.
 */
function collectItems(children: React.ReactNode, keyPrefix = ''): GroupItem[] {
  const items: GroupItem[] = [];
  for (const child of Children.toArray(children)) {
    if (!isValidElement(child)) continue;
    const element = child as GroupItem;
    const key = `${keyPrefix}${element.key}`;
    if (element.type === Fragment) items.push(...collectItems(element.props.children as React.ReactNode, key));
    else items.push(keyPrefix ? cloneElement(element, { key }) : element);
  }
  return items;
}

// Dynamic Type updates mounted native Text without changing the memoized
// group's props. Observe only the scale read by buttonGroupItemStyle.
const defaultFontScale = () => 1;
const getIosFontScale = () => Platform.OS === 'ios' ? PixelRatio.getFontScale() : defaultFontScale();

function subscribeIosFontScale(notify: () => void) {
  if (Platform.OS !== 'ios') return () => {};
  const subscription = Dimensions.addEventListener('change', notify);
  return () => subscription.remove();
}

/** iOS «Жирный текст». До ответа системы считаем обычное начертание: первый кадр не ждёт ОС. */
function useIosBoldText(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
    let alive = true;
    let receivedEvent = false;
    const subscription = AccessibilityInfo.addEventListener?.('boldTextChanged', (value: boolean) => {
      receivedEvent = true;
      if (alive) setEnabled(value);
    });
    AccessibilityInfo.isBoldTextEnabled?.().then((value) => {
      if (alive && !receivedEvent) setEnabled(value);
    }).catch(() => undefined);
    return () => {
      alive = false;
      subscription?.remove?.();
    };
  }, []);
  return enabled;
}

function ButtonGroup({ children, fill = true, align = 'start', size = 'sm', style, testID }: ButtonGroupProps) {
  useSyncExternalStore(subscribeIosFontScale, getIosFontScale, defaultFontScale);
  const boldText = useIosBoldText();
  const items = collectItems(children);
  if (items.length === 0) return null;
  const labelledCount = items.reduce((count, child) => count + (isIconOnlyChild(child) ? 0 : 1), 0);

  return (
    <View testID={testID} style={[styles.row, alignStyles[align], style]}>
      {items.map((child) => {
        const iconOnly = isIconOnlyChild(child);
        const itemStyle = iconOnly ? styles.iconItem : fill ? styles.fillItem : styles.contentItem;
        const isButton = child.type === Button;
        const ownStyle = child.props.style;
        const itemSize = (child.props.size as ButtonProps['size']) ?? size;
        const layoutStyle = fill && !iconOnly
          ? buttonGroupItemStyle(child.props, labelledCount, isButton, itemSize, boldText)
          : null;
        return cloneElement(child, {
          ...(isButton && child.props.size === undefined ? { size } : null),
          // Раскладка группы применяется поверх стиля кнопки: `fullWidth` и
          // собственная ширина потребителя в ряду не действуют.
          ...(isButton ? { fullWidth: false } : null),
          // `Pressable` принимает стиль-функцию; массив с функцией внутри он не раскроет.
          style: typeof ownStyle === 'function'
            ? (state: unknown) => [(ownStyle as (s: unknown) => StyleProp<ViewStyle>)(state), itemStyle, layoutStyle]
            : [ownStyle as StyleProp<ViewStyle>, itemStyle, layoutStyle],
        });
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    gap: DESIGN_TOKENS.spacing.xs,
    alignSelf: 'stretch',
    maxWidth: '100%',
  },
  // Пол (`flexBasis`), нижнюю границу по самому длинному слову (`minWidth`) и поля
  // добавляет `buttonGroupItemStyle` при рендере.
  fillItem: {
    flexGrow: 1,
    flexShrink: 1,
    maxWidth: BUTTON_GROUP_MAX_ITEM_WIDTH,
    width: 'auto',
  },
  contentItem: {
    flexGrow: 0,
    flexShrink: 1,
    flexBasis: 'auto',
    maxWidth: '100%',
    width: 'auto',
  },
  iconItem: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
  },
});

const alignStyles = StyleSheet.create({
  start: { justifyContent: 'flex-start' },
  center: { justifyContent: 'center' },
  end: { justifyContent: 'flex-end' },
});

export default memo(ButtonGroup);
