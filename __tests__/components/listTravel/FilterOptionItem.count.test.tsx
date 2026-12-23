import { render, fireEvent } from '@testing-library/react-native';
import { Platform } from 'react-native';
import FilterOptionItem from '@/components/listTravel/filters/FilterOptionItem';

const original = Platform.OS;
afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: original }));
const styles = {};
const colors = { textOnPrimary: '#fff' } as any;
const renderRow = (countIsCurrent: boolean, count = 5, checked = false, onPress = jest.fn()) =>
  <FilterOptionItem option={{ id: '39', name: 'Польша', count, countIsCurrent }} isSelected={checked} isMultiSelect onPress={onPress} styles={styles} colors={colors} />;

it('web: describes exact count in a separately referenced localized node, not in the checkbox name; removes stale description', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  const screen = await render(renderRow(true));
  const row = screen.getByRole('checkbox', { name: 'Польша' });
  const id = row.props['aria-describedby'];
  expect(id).toBeTruthy();
  expect(screen.getByText('5 совпадений', { includeHiddenElements: true }).props.nativeID).toBe(id);
  await screen.rerender(renderRow(false, 5, true));
  expect(screen.getByRole('checkbox', { name: 'Польша' }).props['aria-describedby']).toBeUndefined();
  expect(screen.queryByText('5 совпадений', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByRole('checkbox', { name: 'Польша' }).props.accessibilityState.checked).toBe(true);
  await screen.rerender(renderRow(true, 1, true));
  expect(screen.getByText('1 совпадение', { includeHiddenElements: true })).toBeTruthy();
});

it('native: keeps the accessible name and checked state; describes current count with localized plural and handles toggle', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  const press = jest.fn();
  const screen = await render(renderRow(true, 2, false, press));
  const row = screen.getByRole('checkbox', { name: 'Польша' });
  expect(row.props.accessibilityHint).toBe('2 совпадения');
  await fireEvent.press(row);
  expect(press).toHaveBeenCalledTimes(1);
  await screen.rerender(renderRow(false, 2, true));
  expect(screen.getByRole('checkbox', { name: 'Польша' }).props.accessibilityHint).toBeUndefined();
});
