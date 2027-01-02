import React from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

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

  it.each(['ios', 'android'] as const)('lifts the card by the keyboard overlap once on %s', async (platform) => {
    (Platform as { OS: string }).OS = platform;
    const listeners: Record<string, (event: unknown) => void> = {};
    const addListener = jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: (event: unknown) => void) => {
      listeners[name] = listener;
      return { remove: noop };
    }) as unknown as typeof Keyboard.addListener);
    let windowHeight = 800;
    const measure = jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((callback) => callback(0, 0, 360, windowHeight));
    try {
      const screen = await renderModal(null);
      const avoiding = () => screen.getByTestId('manual-point-keyboard-avoiding');
      const layout = (height: number) => { windowHeight = height; return fireEvent(avoiding(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height } }, persist: noop }); };
      const reserve = () => StyleSheet.flatten(avoiding().props.style).paddingBottom;
      const keyboard = { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 500, width: 360, height: 300 } };
      await layout(800);
      await act(async () => { listeners[platform === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'](keyboard); });
      expect(reserve()).toBe(300);
      // A window that does resize leaves nothing to reserve.
      await layout(500);
      await waitFor(() => expect(reserve()).toBeUndefined());
    } finally { addListener.mockRestore(); measure.mockRestore(); }
  });
});
