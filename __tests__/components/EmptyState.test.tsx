import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import EmptyState from '@/components/ui/EmptyState';

// Mock Feather icons
jest.mock('@expo/vector-icons', () => ({
  Feather: ({ name, ...props }: any) => {
    const React = require('react');
    const { View } = require('react-native');
    return React.createElement(View, { testID: `feather-${name}`, ...props });
  },
}));

// Mock useWindowDimensions
jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  const mockRN: any = {};
  for (const key in RN) {
    if (
      key !== 'ProgressBarAndroid' &&
      key !== 'Clipboard' &&
      key !== 'PushNotificationIOS' &&
      key !== 'DevSettings'
    ) {
      mockRN[key] = RN[key];
    }
  }
  mockRN.useWindowDimensions = () => ({ width: 375, height: 667 });
  mockRN.ProgressBarAndroid = RN.ProgressBarAndroid || {};
  mockRN.Clipboard = RN.Clipboard || {};
  mockRN.PushNotificationIOS = RN.PushNotificationIOS || {};
  mockRN.DevSettings = RN.DevSettings || {
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };
  return mockRN;
});

describe('EmptyState', () => {
  it('should render with icon, title and description', async () => {
    const { toJSON, getByTestId } = await render(
      <EmptyState
        density="full"
        icon="inbox"
        title="No items"
        description="There are no items to display"
      />
    );

    // Проверяем, что компонент рендерится
    const tree = toJSON();
    expect(tree).toBeTruthy();
    
    // Проверяем структуру через JSON
    const treeStr = JSON.stringify(tree);
    expect(treeStr).toContain('No items');
    expect(treeStr).toContain('There are no items to display');
    
    // Проверяем наличие иконки через testID
    expect(getByTestId('feather-inbox')).toBeTruthy();
  });

  it('should render action button when provided', async () => {
    const onPress = jest.fn();
    const { getByRole, toJSON } = await render(
      <EmptyState
        density="full"
        icon="inbox"
        title="No items"
        description="There are no items to display"
        action={{
          label: 'Add Item',
          onPress,
        }}
      />
    );

    // Проверяем структуру через JSON
    const tree = toJSON();
    const treeStr = JSON.stringify(tree);
    expect(treeStr).toContain('Add Item');

    await fireEvent.press(getByRole('button', { name: 'Add Item' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('should pass custom layout action style while preserving primary button color', async () => {
    const customActionStyle = { alignSelf: 'stretch' as const, backgroundImage: 'none' };
    const { getByRole } = await render(
      <EmptyState
        density="full"
        icon="inbox"
        title="No items"
        description="There are no items to display"
        action={{
          label: 'Add Item',
          onPress: jest.fn(),
          style: customActionStyle as any,
        }}
      />
    );

    expect(getByRole('button', { name: 'Add Item' })).toBeTruthy();
    const rawProps = mockActionProps.get('Add Item');
    expect(typeof rawProps?.style).toBe('function');
    const buttonStyle = rawProps.style({ pressed: false, hovered: false });

    expect(StyleSheet.flatten(buttonStyle)).toMatchObject({
      ...customActionStyle,
      backgroundColor: '#7a9d8f',
    });
  });

  it('should not render action button when not provided', async () => {
    const { toJSON } = await render(
      <EmptyState
        density="full"
        icon="inbox"
        title="No items"
        description="There are no items to display"
      />
    );

    const tree = toJSON();
    const treeStr = JSON.stringify(tree);
    expect(treeStr).not.toContain('Add Item');
  });

  it('should use custom icon size', async () => {
    const { toJSON } = await render(
      <EmptyState
        density="full"
        icon="inbox"
        title="No items"
        description="Description"
        iconSize={120}
      />
    );

    // Проверяем, что компонент рендерится с кастомным размером
    const tree = toJSON();
    expect(tree).toBeTruthy();
  });

  it('should use custom icon color', async () => {
    const { toJSON } = await render(
      <EmptyState
        density="full"
        icon="inbox"
        title="No items"
        description="Description"
        iconColor="#ff0000"
      />
    );

    // Проверяем, что компонент рендерится с кастомным цветом
    const tree = toJSON();
    expect(tree).toBeTruthy();
  });

  it('should use default icon size when not provided', async () => {
    const { toJSON } = await render(
      <EmptyState
        density="full"
        icon="inbox"
        title="No items"
        description="Description"
      />
    );

    // Проверяем, что компонент рендерится с дефолтным размером
    const tree = toJSON();
    expect(tree).toBeTruthy();
  });

  describe('density (#2104)', () => {
    const flat = (node: any) => StyleSheet.flatten(node.props.style) || {};
    const circleOf = (getByTestId: any, icon: string) => {
      let node = getByTestId(`feather-${icon}`).parent;
      while (node && flat(node).borderRadius == null) node = node.parent;
      return node;
    };

    it('compact: без flex/minHeight, круг 56, иконка 28, testID кнопок', async () => {
      const onPress = jest.fn();
      const { getByTestId } = await render(
        <EmptyState
          density="compact"
          icon="map"
          title="Ваши маршруты появятся здесь"
          description="Описание"
          action={{ label: 'Создать', onPress }}
          secondaryAction={{ label: 'Квест', onPress }}
        />
      );
      const root = flat(getByTestId('empty-state'));
      expect(root.minHeight).toBeUndefined();
      expect(root.flex).toBeUndefined();
      const circle = flat(circleOf(getByTestId, 'map'));
      expect(circle.width).toBe(56);
      expect(circle.height).toBe(56);
      expect(getByTestId('feather-map').props.size).toBe(28);
      await fireEvent.press(getByTestId('empty-state-action'));
      expect(onPress).toHaveBeenCalledTimes(1);
      expect(getByTestId('empty-state-secondary-action')).toBeTruthy();
    });

    it('full: прежний вид — minHeight и круг больше компактного', async () => {
      const { getByTestId } = await render(
        <EmptyState density="full" icon="map" title="T" description="D" />
      );
      const root = flat(getByTestId('empty-state'));
      expect(root.minHeight).toBeGreaterThanOrEqual(260);
      expect(root.flex).toBe(1);
      expect(flat(circleOf(getByTestId, 'map')).width).toBeGreaterThan(56);
    });

    // MOBILE-BUTTON-STACK-001: пара кнопок `md` с полями 32 и 24 px в `full` не помещалась в
    // ряд телефона. Группа из двух и более кнопок получает ту же раскладку, что `compact`;
    // одиночная кнопка `full` остаётся прежней `md`.
    it('full: две кнопки делят ряд как в compact, одиночная остаётся md', async () => {
      // Оценка ширины слова учитывает системный масштаб шрифта; в jest он равен 2.
      const fontScale = jest.spyOn(require('react-native').PixelRatio, 'getFontScale').mockReturnValue(1);
      const { getByTestId, rerender } = await render(
        <EmptyState
          density="full"
          icon="heart"
          title="T"
          action={{ label: 'Найти маршруты', onPress: jest.fn() }}
          secondaryAction={{ label: 'Популярные маршруты', onPress: jest.fn() }}
        />
      );
      for (const id of ['empty-state-action', 'empty-state-secondary-action']) {
        const style = flat(getByTestId(id));
        // Узкая группа: пол — область нажатия, поля группы 8 поверх полей шкалы `sm`.
        expect(style).toMatchObject({ flexGrow: 1, flexShrink: 1, paddingLeft: 8, paddingRight: 8 });
        expect(style.flexBasis).toBeGreaterThanOrEqual(44);
        expect(style.minWidth).toBeGreaterThan(44);
      }
      const row = flat(getByTestId('empty-state-action').parent as any);
      expect(row).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
      const total = (flat(getByTestId('empty-state-action')).minWidth as number)
        + (flat(getByTestId('empty-state-secondary-action')).minWidth as number) + 8;
      // Ряд телефона 320 px за вычетом полей экрана.
      expect(total).toBeLessThanOrEqual(288);

      await rerender(
        <EmptyState density="full" icon="heart" title="T" action={{ label: 'Найти маршруты', onPress: jest.fn() }} />
      );
      const single = flat(getByTestId('empty-state-action'));
      expect(single.paddingHorizontal).toBe(32);
      expect(single.flexBasis).toBeUndefined();
      fontScale.mockRestore();
    });

    it('moreActions и собственные testID действий, описание необязательно', async () => {
      const onMore = jest.fn();
      const { getByTestId, queryByText } = await render(
        <EmptyState
          density="compact"
          testID="panel-empty"
          icon="map-pin"
          title="Ничего не нашлось"
          action={{ label: 'Расширить', onPress: jest.fn(), testID: 'empty-expand-radius' }}
          moreActions={[{ label: 'Фильтры', onPress: onMore, testID: 'empty-open-filters' }]}
        />
      );
      expect(getByTestId('panel-empty')).toBeTruthy();
      expect(getByTestId('empty-expand-radius')).toBeTruthy();
      await fireEvent.press(getByTestId('empty-open-filters'));
      expect(onMore).toHaveBeenCalledTimes(1);
      expect(queryByText('undefined')).toBeNull();
    });
  });

  // #2114: компактная заглушка часто монтируется после ответа данных, а useResponsive
  // даёт новому потребителю один кадр «до гидратации» (desktop). Вид не должен зависеть
  // от ширины — иначе второй кадр перекладывает кнопки и сдвигает всё ниже.
  it('compact не зависит от ширины, full — зависит', async () => {
    const { createEmptyStateStyles } = require('@/components/ui/EmptyState');
    const { getThemedColors } = require('@/hooks/useTheme');
    const colors = getThemedColors(false);
    const flat = (styles: Record<string, unknown>) =>
      JSON.stringify(Object.fromEntries(Object.entries(styles).map(([k, v]) => [k, StyleSheet.flatten(v as never)])));
    expect(flat(createEmptyStateStyles(colors, 'compact', true))).toEqual(flat(createEmptyStateStyles(colors, 'compact', false)));
    expect(flat(createEmptyStateStyles(colors, 'full', true))).not.toEqual(flat(createEmptyStateStyles(colors, 'full', false)));
  });

  // #5406: на 320 dp у «У вас пока нет точек» пропадало последнее слово. Коробка заголовка
  // шире собственного замера текста; процент от ширины блока запрещён — в центрирующем
  // родителе (пустая панель сообщений) он переносил последнее слово на любой ширине.
  it('gives the title the full block width and a fixed reserve instead of a percentage', async () => {
    const { getByText } = await render(
      <EmptyState density="compact" icon="map-pin" title="У вас пока нет точек" />,
    );
    const { createEmptyStateStyles } = require('@/components/ui/EmptyState');
    const { getThemedColors } = require('@/hooks/useTheme');
    const colors = getThemedColors(false);
    const titles = [
      getByText('У вас пока нет точек').props.style,
      createEmptyStateStyles(colors, 'compact', true).title,
      createEmptyStateStyles(colors, 'full', true).title,
      createEmptyStateStyles(colors, 'full', false).title,
    ].map((style) => StyleSheet.flatten(style));
    for (const title of titles) {
      expect(title).toMatchObject({ alignSelf: 'stretch', paddingHorizontal: 4, textAlign: 'center' });
      expect(title.maxWidth).toBeUndefined();
    }
  });

  // Кнопки компактной заглушки стоят в ряд на любой ширине: узко — делят строку поровну
  // (не уже самого длинного слова подписи), шире планшета — по ширине подписи; первый кадр
  // (React в узком варианте) на широком экране выправляет critical CSS из того же реестра.
  it('кнопки compact — реестр по ширине и правило critical CSS', () => {
    const { EMPTY_STATE_LAYOUT } = require('@/components/ui/emptyStateLayout');
    const { createEmptyStateStyles } = require('@/components/ui/EmptyState');
    const { getThemedColors } = require('@/hooks/useTheme');
    const { breakpointStyle } = require('@/utils/breakpointLayout');
    const { buildCriticalCSS } = require('@/utils/criticalCSSBuilder');
    expect(breakpointStyle(EMPTY_STATE_LAYOUT, 'compactActions', false)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', gap: 8 });
    expect(breakpointStyle(EMPTY_STATE_LAYOUT, 'compactActions', true)).toMatchObject({ flexDirection: 'row', gap: 12 });
    expect(breakpointStyle(EMPTY_STATE_LAYOUT, 'compactActionItem', false)).toMatchObject({ flexGrow: 1, flexBasis: 44, paddingLeft: 8, paddingRight: 8 });
    expect(breakpointStyle(EMPTY_STATE_LAYOUT, 'compactActionItem', true)).toMatchObject({ flexGrow: 0, flexBasis: 'auto', paddingLeft: 12, paddingRight: 12 });
    // Одиночная кнопка блока ряда не получает: длинная подпись обязана переноситься сама.
    const compact = createEmptyStateStyles(getThemedColors(false), 'compact', true);
    expect(StyleSheet.flatten(compact.actionButton)).toMatchObject({ flexShrink: 1, paddingHorizontal: 12 });
    expect(StyleSheet.flatten(compact.secondaryActionButton)).toMatchObject({ flexShrink: 1, paddingHorizontal: 12 });
    expect(buildCriticalCSS()).toContain('[data-bp-layout="emptyState-compactActions"]{flex-direction:row !important');
    expect(buildCriticalCSS()).toContain('[data-bp-layout="emptyState-compactActionItem"]{flex-grow:0 !important');
    // Нижняя граница кнопки по слову подписи задана инлайном в узком варианте — на широком
    // экране её до гидратации обязан снять critical CSS.
    expect(buildCriticalCSS()).toMatch(/emptyState-compactActionItem"\]\{[^}]*min-width:0(px)? !important/);
    // То же с полями: узкий inline-стиль даёт 8, на широком экране кнопка обязана получить 12 с первого кадра.
    expect(buildCriticalCSS()).toMatch(/emptyState-compactActionItem"\]\{[^}]*padding-left:12px !important;[^}]*padding-right:12px !important/);
  });
});

// Observe the public component input while retaining its normal host rendering.
const captureNative = require('react-native')
const capturedOriginalPressable = captureNative.Pressable
const mockActionProps = new Map<string, any>()
beforeAll(() => {
  captureNative.Pressable = require('react').forwardRef((props: any, ref: any) => {
    const key = props.accessibilityLabel === 'Add Item' ? props.accessibilityLabel : null
    if (key) mockActionProps.set(key, props)
    return require('react').createElement(capturedOriginalPressable, { ...props, ref })
  })
})
afterAll(() => { captureNative.Pressable = capturedOriginalPressable })
beforeEach(() => { mockActionProps.clear() })
