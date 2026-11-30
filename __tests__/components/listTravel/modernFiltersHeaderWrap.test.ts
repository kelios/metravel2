import { Platform, StyleSheet } from 'react-native';
import { getThemedColors } from '@/constants/designSystem';
import { createModernFiltersStyles } from '@/components/listTravel/filters/modernFiltersStyles';

// #3538: на Android шапка панели фильтров «Фильтры · N маршрутов · [Сбросить N]
// [toggle] [×]» не влезала в 360–412 dp. Несжимаемый чип результатов вылезал из
// headerLeft (flex: 1 → flexBasis 0) под пилюлю «Сбросить N». Контракт: на native
// ряд переносится (headerRight уходит на вторую строку у правого края), web — прежний.
describe('ModernFilters header row layout (#3538)', () => {
  const originalOS = Platform.OS;
  const build = (os: string) => {
    (Platform as { OS: string }).OS = os;
    return createModernFiltersStyles(getThemedColors(false) as never);
  };

  afterEach(() => {
    (Platform as { OS: string }).OS = originalOS;
  });

  it.each(['android', 'ios'])('wraps the header row instead of overlapping on %s', (os) => {
    const styles = build(os);
    const header = StyleSheet.flatten(styles.header);
    const left = StyleSheet.flatten(styles.headerLeft);
    const right = StyleSheet.flatten(styles.headerRight);
    const chip = StyleSheet.flatten(styles.headerCountChip);

    expect(header.flexWrap).toBe('wrap');
    // Content-sized basis: Yoga can only wrap headerRight when headerLeft's
    // hypothetical width is its content, not 0 (which `flex: 1` would give).
    expect(left.flex).toBeUndefined();
    expect(left.flexBasis).toBe('auto');
    expect(left.flexWrap).toBe('wrap');
    expect(right.flexShrink).toBe(0);
    expect(right.marginLeft).toBe('auto');
    // The count chip stays whole (F-39 contract) — space comes from wrapping.
    expect(chip.flexShrink).toBe(0);
  });

  it('keeps the web header unchanged', () => {
    const styles = build('web');
    const header = StyleSheet.flatten(styles.header);
    const left = StyleSheet.flatten(styles.headerLeft);
    const right = StyleSheet.flatten(styles.headerRight);

    expect(header.flexWrap).toBeUndefined();
    expect(left.flex).toBe(1);
    expect(left.flexBasis).toBeUndefined();
    expect(left.flexWrap).toBeUndefined();
    expect(right.marginLeft).toBeUndefined();
  });
});
