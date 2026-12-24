import React from 'react';
import { Keyboard, Platform, StyleSheet } from 'react-native';
import { act, render } from '@testing-library/react-native';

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

  it('Android: клавиатура уменьшает подложку, а не сдвигает карточку полной высоты под клавиатуру', async () => {
    const originalOS = Platform.OS;
    (Platform.OS as string) = 'android';
    const listeners: Record<string, (event?: unknown) => void> = {};
    const spy = jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: (event?: unknown) => void) => {
      listeners[name] = listener;
      return { remove: jest.fn() };
    }) as never);
    try {
      const screen = await renderModal(null);
      const overlayStyle = () => StyleSheet.flatten(screen.getByTestId('manual-point-keyboard-avoiding').props.style);
      expect(overlayStyle().paddingBottom).toBeUndefined();
      await act(async () => { listeners.keyboardDidShow({ endCoordinates: { height: 300 } }); });
      expect(overlayStyle().paddingBottom).toBeGreaterThanOrEqual(300);
      expect(StyleSheet.flatten(screen.getByTestId('manual-point-card').props.style)?.marginBottom).toBeUndefined();
      await act(async () => { listeners.keyboardDidHide(); });
      expect(overlayStyle().paddingBottom).toBeUndefined();
    } finally {
      spy.mockRestore();
      (Platform.OS as string) = originalOS;
    }
  });
});
