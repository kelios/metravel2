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


it('web: only settled finite nonnegative integer counts are described; known zero is not unknown', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  const row = (count: number | undefined, countIsCurrent = true) => (
    <FilterOptionItem option={{ id: '39', name: 'Польша', count, countIsCurrent }} isSelected isMultiSelect onPress={jest.fn()} styles={styles} colors={colors} />
  );
  const screen = await render(row(0));
  const id = screen.getByRole('checkbox', { name: 'Польша' }).props['aria-describedby'];
  expect(screen.getByText('0 совпадений', { includeHiddenElements: true }).props.nativeID).toBe(id);
  for (const [count, current] of [[undefined, true], [NaN, true], [-1, true], [1.5, true], [181, false]] as const) {
    await screen.rerender(row(count, current));
    const checkbox = screen.getByRole('checkbox', { name: 'Польша' });
    expect(checkbox.props['aria-describedby']).toBeUndefined();
    expect(checkbox.props.accessibilityState.checked).toBe(true);
  }
});
