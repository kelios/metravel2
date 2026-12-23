// #5350: окно «Добавить точку вручную» растёт по содержимому до `maxHeight`.
// Список полей с `flex: 1` (flexBasis 0) в таком окне на native (Yoga)
// схлопывается в ноль: на iPhone форма оставалась без полей. Jest раскладку не
// считает, поэтому контракт закреплён на стиле.

import { StyleSheet } from 'react-native';

import { createStyles } from '@/components/UserPoints/PointsList.styles';
import { getThemedColors } from '@/constants/designSystem';

describe('PointsList manual modal layout', () => {
  const styles = createStyles(getThemedColors(false) as any);

  it('sizes the modal by its content up to a ceiling', () => {
    const modal = StyleSheet.flatten(styles.manualModal);

    expect(modal.maxHeight).toBeDefined();
    expect(modal.height).toBeUndefined();
    expect(modal.flex).toBeUndefined();
  });

  it('keeps the field list content-sized so Yoga cannot collapse it to zero', () => {
    const scroll = StyleSheet.flatten(styles.manualScroll);

    expect(scroll.flex).toBeUndefined();
    expect(scroll.flexBasis).toBe('auto');
    expect(scroll.flexShrink).toBe(1);
  });
});
