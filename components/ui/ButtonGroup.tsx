import React, { Children, Fragment, cloneElement, isValidElement, memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import Button, { type ButtonProps } from '@/components/ui/Button';
import IconButton from '@/components/ui/IconButton';
import { BUTTON_GROUP_MAX_ITEM_WIDTH, estimateButtonMinWidth } from '@/components/ui/buttonGroupLayout';
import { DESIGN_TOKENS } from '@/constants/designSystem';

type ButtonGroupAlign = 'start' | 'center' | 'end';

type ButtonGroupProps = {
  /** Кнопки группы: `ui/Button` и `ui/IconButton`. Условные (`cond && <Button/>`) и фрагменты допустимы. */
  children: React.ReactNode;
  /**
   * Кнопки делят ряд поровну (по умолчанию), но каждая не шире
   * `BUTTON_GROUP_MAX_ITEM_WIDTH` и не уже самого длинного слова своей подписи: на
   * телефоне две кнопки занимают строку целиком, на широком экране не превращаются
   * в полосы. `false` — строго по ширине подписи.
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
 *   (оценка — `buttonGroupLayout.ts`). Не хватает ряда — лишняя кнопка переносится
 *   на следующую строку целиком. Граница «по всей подписи» (`flexBasis: 'auto'`)
 *   не годится: две длинные подписи не помещались в ряд и вставали столбиком;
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
 * снятие `fullWidth` группа передаёт только самой `ui/Button`.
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

function ButtonGroup({ children, fill = true, align = 'start', size = 'sm', style, testID }: ButtonGroupProps) {
  const items = collectItems(children);
  if (items.length === 0) return null;

  return (
    <View testID={testID} style={[styles.row, alignStyles[align], style]}>
      {items.map((child) => {
        const iconOnly = isIconOnlyChild(child);
        const itemStyle = iconOnly ? styles.iconItem : fill ? styles.fillItem : styles.contentItem;
        const isButton = child.type === Button;
        const ownStyle = child.props.style;
        const itemSize = (child.props.size as ButtonProps['size']) ?? size;
        const minWidthStyle = fill && !iconOnly
          ? {
              minWidth: estimateButtonMinWidth({
                label: typeof child.props.label === 'string' ? child.props.label : undefined,
                size: itemSize,
                hasIcon: Boolean(child.props.icon || child.props.trailingIcon),
              }),
            }
          : null;
        return cloneElement(child, {
          ...(isButton && child.props.size === undefined ? { size } : null),
          // Раскладка группы применяется поверх стиля кнопки: `fullWidth` и
          // собственная ширина потребителя в ряду не действуют.
          ...(isButton ? { fullWidth: false } : null),
          // `Pressable` принимает стиль-функцию; массив с функцией внутри он не раскроет.
          style: typeof ownStyle === 'function'
            ? (state: unknown) => [(ownStyle as (s: unknown) => StyleProp<ViewStyle>)(state), itemStyle, minWidthStyle]
            : [ownStyle as StyleProp<ViewStyle>, itemStyle, minWidthStyle],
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
  // `minWidth` каждой кнопки — оценка её самого длинного слова, задаётся при рендере.
  fillItem: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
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
