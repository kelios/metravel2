import { fireEvent, render } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import type { PublicTrip } from '@/api/publicTrips';
import PublicTripFilters from '@/components/trips/PublicTripFilters';

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => new Proxy({}, { get: () => '#222222' }),
}));

const originalPlatform = Platform.OS;
const trip = { region: 'Минск', tripType: 'car' } as PublicTrip;

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
  jest.restoreAllMocks();
});

function catalogStyles(calls: unknown[][]) {
  return calls.map(([styles]) => styles).find((styles) =>
    !!styles && typeof styles === 'object' && 'selectWrap' in styles);
}

it.each(['ios', 'android'] as const)('keeps the styled native filter and selects a region on %s', async (platform) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: platform });
  const createStyles = jest.spyOn(StyleSheet, 'create');
  const onChange = jest.fn();
  const view = await render(<PublicTripFilters trips={[trip]} value={{}} onChange={onChange} />);

  expect(catalogStyles(createStyles.mock.calls)).toMatchObject({
    nativeSelect: { minHeight: 44 },
    modalSheet: { maxWidth: 420 },
    optionRow: { minHeight: 48 },
  });
  await fireEvent.press(view.getByTestId('trip-filter-region'));
  await fireEvent.press(view.getByText('Минск'));
  expect(onChange).toHaveBeenCalledWith({ region: 'Минск' });
  expect(view.queryByText('Минск')).toBeNull();
});
