// #5350: окно «Превью карточки» растёт по содержимому до `maxHeight`. Список с
// `flex: 1` (flexBasis 0) в таком окне на native (Yoga) схлопывается в ноль, и от
// превью остаётся один заголовок. Jest раскладку не считает, поэтому контракт
// закреплён на стиле отрисованного списка.

import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';

import TravelPreviewModal from '@/components/travel/TravelPreviewModal';

describe('TravelPreviewModal layout', () => {
  it('keeps the preview list content-sized so Yoga cannot collapse it to zero', async () => {
    const { getByTestId } = await render(
      <TravelPreviewModal visible onClose={() => {}} formData={{ name: 'Тест' } as any} />,
    );

    const scroll = StyleSheet.flatten(getByTestId('travel-preview-scroll').props.style);

    expect(scroll.flex).toBeUndefined();
    expect(scroll.flexBasis).toBe('auto');
    expect(scroll.flexShrink).toBe(1);
  });
});
