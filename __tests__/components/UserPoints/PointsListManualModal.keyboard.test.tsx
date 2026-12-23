import React from 'react';
import { render } from '@testing-library/react-native';

import { PointsListManualModal } from '@/components/UserPoints/PointsListManualModal';

const noop = () => {};

const renderModal = (editingPointId: number | null) => render(
  <PointsListManualModal
    styles={{ manualOverlay: { flex: 1 }, manualScroll: { flexShrink: 1 } } as any}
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
  it.each([null, 7])('keeps Save outside the scroll and the color list scrollable (editing=%s)', async (editingPointId) => {
    const screen = await renderModal(editingPointId);
    const scroll = screen.getByTestId('manual-point-scroll');
    expect(screen.getByTestId('manual-point-keyboard-avoiding')).toBeTruthy();
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(scroll.props.style).toEqual(expect.objectContaining({ flexShrink: 1 }));
    expect(scroll.props.style?.flex).toBeUndefined();
    expect(screen.getByText('Сохранить')).toBeTruthy();
    expect(screen.getByLabelText('Цвет #ff0000')).toBeTruthy();
  });
});