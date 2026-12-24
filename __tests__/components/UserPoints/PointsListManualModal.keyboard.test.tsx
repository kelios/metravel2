import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';

import { getThemedColors } from '@/constants/designSystem';
import { createStyles } from '@/components/UserPoints/PointsList.styles';
import { PointsListManualModal } from '@/components/UserPoints/PointsListManualModal';

const noop = () => {};

const renderModal = (editingPointId: number | null) => render(
  <PointsListManualModal
    styles={createStyles(getThemedColors(false))}
    visible
    editingPointId={editingPointId}
    onClose={noop}
    manualName=""
    onChangeName={noop}
    manualError={null}
    manualCoords=""
    manualLat=""
    onChangeLat={noop}
    manualLng=""
    onChangeLng={noop}
    categoryOptions={[]}
    manualCategoryIds={[]}
    onChangeCategoryIds={noop}
    manualColorOptions={['#ff0000']}
    manualColor="#ff0000"
    onChangeColor={noop}
    isSavingManual={false}
    onSave={noop}
  />,
);

describe('PointsListManualModal keyboard avoidance', () => {
  const originalPlatform = Platform.OS;
  afterEach(() => { (Platform as { OS: string }).OS = originalPlatform; });
  it.each([['ios', null], ['ios', 7], ['android', null], ['android', 7]] as const)('keeps Save outside the scroll and the color list scrollable (%s, editing=%s)', async (platform, editingPointId) => {
    (Platform as { OS: string }).OS = platform;
    const screen = await renderModal(editingPointId);
    const scroll = screen.getByTestId('manual-point-scroll');
    expect(screen.getByTestId('manual-point-keyboard-avoiding')).toBeTruthy();
    const cardStyle = StyleSheet.flatten(screen.getByTestId('manual-point-card').props.style);
    expect(cardStyle).toEqual(expect.objectContaining({ flexShrink: 1, maxHeight: '88%' }));
    expect(cardStyle.marginBottom).toBeUndefined();
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(StyleSheet.flatten(scroll.props.style)).toEqual(expect.objectContaining({ flexShrink: 1 }));
    expect(StyleSheet.flatten(scroll.props.style).flex).toBeUndefined();
    expect(screen.getByText('Сохранить')).toBeTruthy();
    expect(screen.getByLabelText('Цвет #ff0000')).toBeTruthy();
  });
});