import { act, render } from '@testing-library/react-native';
import { Keyboard, ScrollView, StyleSheet } from 'react-native';

import { keyboardScrollOf } from '@/__tests__/helpers/keyboardForm';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { LAYOUT } from '@/constants/layout';

const SAFE_AREA_BOTTOM = 24;
let mockRootBottomOverlap = 0;

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: '42' }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: SAFE_AREA_BOTTOM, left: 0, right: 0 }),
}));

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({ background: 'white' }),
}));

jest.mock('@/hooks/useSoftKeyboardInset', () => ({
  useSoftKeyboardInset: () => ({
    rootBottomOverlap: mockRootBottomOverlap,
  }),
}));

jest.mock('@/components/trips/PublicTripDetail', () => {
  return function PublicTripDetail() {
    const { Text } = require('react-native');
    return <Text testID="trip-detail-stub">trip</Text>;
  };
});

describe('TripDetailScreen (native) bottom dock reserve', () => {
  // BottomDock на native — absolute-оверлей поверх контента, поэтому без резерва
  // кнопка «Отправить заявку» формы «Хочу поехать» уходила под док (#1061).
  it('reserves tab bar height plus safe area at the bottom of the scroll content', async () => {
    const TripDetailScreen = require('@/app/(tabs)/trips/[id].native').default;
    const { getByTestId } = await render(<TripDetailScreen />);

    const reserve = getByTestId('trip-detail-bottom-reserve');
    const reserveStyle = StyleSheet.flatten(reserve.props.style);

    expect(reserveStyle.height).toBe(
      LAYOUT.tabBarHeight + SAFE_AREA_BOTTOM + DESIGN_TOKENS.spacing.xl,
    );
    expect(reserveStyle.height).toBeGreaterThan(LAYOUT.tabBarHeight + SAFE_AREA_BOTTOM);
  });

  // #5557: место под клавиатурой даёт общая прокрутка; второй резерв в footer удвоил бы его.
  it('leaves the keyboard to the shared form scroll and keeps the footer unchanged', async () => {
    // Второй счёт той же клавиатуры, если он вернётся на экран, изменит footer.
    mockRootBottomOverlap = 300;
    const listeners: Record<string, (event: unknown) => void> = {};
    jest.spyOn(Keyboard, 'metrics').mockReturnValue(undefined);
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: () => void) => {
      listeners[name] = listener;
      return { remove: () => undefined };
    }) as unknown as typeof Keyboard.addListener);
    Object.assign(ScrollView.prototype, {
      measureInWindow: (answer: (...rect: number[]) => void) => answer(0, 0, 375, 667),
    });

    const TripDetailScreen = require('@/app/(tabs)/trips/[id].native').default;
    const { getByTestId } = await render(<TripDetailScreen />);
    const footer = () => StyleSheet.flatten(getByTestId('trip-detail-bottom-reserve').props.style).height;
    await act(async () => listeners.keyboardDidShow({ endCoordinates: { screenY: 367, height: 300 } }));

    const scroll = keyboardScrollOf(getByTestId('trip-detail-stub'));
    // Отступ содержимого экрана (16) и 300 pt, которые закрыла клавиатура.
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom).toBe(316);
    expect(footer()).toBe(LAYOUT.tabBarHeight + SAFE_AREA_BOTTOM + DESIGN_TOKENS.spacing.xl);
    mockRootBottomOverlap = 0;
    jest.restoreAllMocks();
  });
});
