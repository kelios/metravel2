import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { PixelRatio, Platform, StyleSheet, View } from 'react-native';
import { BottomChromeInsetProvider, asBottomDimension, useScrollBottomPadding, useViewportScreenBottomInset } from '@/components/layout/bottomChromeInset';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { SyncIndicator } from '@/components/ui/SyncIndicator';

const mockPush = jest.fn();
const mockRefresh = jest.fn<Promise<'online' | 'offline' | 'unavailable'>, []>();
jest.mock('@/utils/nativeQueryOnlineListener', () => ({ requestNativeNetworkRefresh: () => mockRefresh() }));
let mockConnected = false;

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isConnected: mockConnected }),
}));

jest.mock('@/hooks/useSafeAreaInsetsSafe', () => ({
  useSafeAreaInsetsSafe: () => ({ top: 24, right: 0, bottom: 34, left: 0 }),
}));

jest.mock('react-native-reanimated', () => {
  const Reanimated = require('react-native-reanimated/mock');
  Reanimated.default.call = () => {};
  return Reanimated;
});

describe('SyncIndicator', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockRefresh.mockReset().mockResolvedValue('offline');
    mockConnected = false;
  });

  it('keeps the offline saved-content action above the measured dock and out of the header', async () => {
    const { getByLabelText, getByText, getByTestId } = await render(
      <BottomChromeInsetProvider measuredHeight={89}><SyncIndicator /></BottomChromeInsetProvider>,
    );
    const banner = getByTestId('sync-indicator-banner');
    const message = getByText('Нет сети. Сохранённые материалы доступны.');
    const action = getByLabelText('Открыть сохранённое');

    expect(banner.props.pointerEvents).toBe('box-none');
    const position = StyleSheet.flatten(banner.props.style);
    expect(position.bottom).toBe(89 + DESIGN_TOKENS.spacing.xs);
    expect(position.top).toBeUndefined();
    expect(getByTestId('sync-indicator-layer').props.pointerEvents).toBe('box-none');
    expect(StyleSheet.flatten(action.props.style).minHeight).toBe(44);
    expect(message.props.numberOfLines).toBe(2);
    expect(action).toBeTruthy();

    await fireEvent.press(action);
    expect(mockPush).toHaveBeenCalledWith('/offline');
  });

  it('keeps the saved-content action above the safe area when the route hides the dock', async () => {
    const { getByTestId } = await render(
      <BottomChromeInsetProvider measuredHeight={0}><SyncIndicator /></BottomChromeInsetProvider>,
    );
    expect(StyleSheet.flatten(getByTestId('sync-indicator-banner').props.style).bottom)
      .toBe(34 + DESIGN_TOKENS.spacing.xs);
  });

  it.each(['ios', 'android'] as const)('publishes measured visible geometry and releases it after reconnect or unmount on %s', async os => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    const extra = 16;
    const gap = DESIGN_TOKENS.spacing.xs;
    const Probe = () => {
      const scroll = useScrollBottomPadding(extra);
      const { bottom } = useViewportScreenBottomInset();
      return <><View testID="scroll" style={{ paddingBottom: asBottomDimension(scroll) }} />
        <View testID="viewport" style={{ paddingBottom: asBottomDimension(bottom) }} /></>;
    };
    const Fixture = ({ dock = 89, show = true }: { dock?: number; show?: boolean }) => (
      <BottomChromeInsetProvider measuredHeight={dock}>
        <Probe />
        {show && <SyncIndicator />}
      </BottomChromeInsetProvider>
    );
    try {
      mockConnected = true;
      const view = await render(<Fixture />);
      const scrollPadding = () => StyleSheet.flatten(view.getByTestId('scroll').props.style).paddingBottom;
      const viewportPadding = () => StyleSheet.flatten(view.getByTestId('viewport').props.style).paddingBottom;
      const layout = (y: number, height: number) => ({ nativeEvent: { layout: { x: 0, y, width: 400, height } } });
      const measure = async (layerHeight: number, bannerHeight: number, anchor: number, online = false) => {
        await fireEvent(view.getByTestId('sync-indicator-layer'), 'layout', layout(0, layerHeight));
        const banner = view.getByTestId('sync-indicator-banner');
        const announcement = view.getByLabelText(online ? 'Синхронизация данных' : 'Нет сети. Сохранённые материалы доступны.');
        expect(announcement.props.accessibilityRole).toBe('alert');
        await fireEvent(banner, 'layout', layout(layerHeight - anchor - gap - bannerHeight, bannerHeight));
        expect(StyleSheet.flatten(banner.props.style).bottom).toBe(anchor + gap);
      };

      expect(scrollPadding()).toBe(89 + extra);
      expect(view.queryByTestId('sync-indicator-layer')).toBeNull();
      mockConnected = false;
      await view.rerender(<Fixture />);
      // Before first layout the old dock reservation remains.
      expect(scrollPadding()).toBe(89 + extra);
      await measure(800, 60, 89);
      expect(scrollPadding()).toBe(89 + gap + 60 + extra);
      expect(viewportPadding()).toBe(89);
      // A taller/wrapped notice and resized window: measure new coordinates.
      await measure(520, 92, 89);
      expect(scrollPadding()).toBe(89 + gap + 92 + extra);

      await view.rerender(<Fixture dock={0} />);
      await measure(520, 60, 34);
      expect(scrollPadding()).toBe(34 + gap + 60 + extra);
      expect(viewportPadding()).toBe(0);
      await fireEvent.press(view.getByLabelText('Открыть сохранённое'));
      expect(mockPush).toHaveBeenCalledWith('/offline');

      mockConnected = true;
      await view.rerender(<Fixture dock={0} />);
      await measure(520, 32, 34, true);
      expect(scrollPadding()).toBe(34 + gap + 32 + extra);
      await act(async () => { jest.advanceTimersByTime(3350); });
      expect(view.queryByTestId('sync-indicator-layer')).toBeNull();
      expect(scrollPadding()).toBe(extra);

      mockConnected = false;
      await view.rerender(<Fixture dock={0} />);
      expect(scrollPadding()).toBe(extra);
      await measure(520, 60, 34);
      expect(scrollPadding()).toBe(34 + gap + 60 + extra);
      await view.rerender(<Fixture dock={0} show={false} />);
      expect(scrollPadding()).toBe(extra);
      await view.unmount();
    } finally {
      jest.useRealTimers();
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    }
  });

  it('fits both actions in one row on a 320dp phone with default font scale (#4543)', async () => {
    const scale = jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(1);
    try {
      const ui = await render(<BottomChromeInsetProvider measuredHeight={0}><SyncIndicator /></BottomChromeInsetProvider>);
      const row = ui.getByTestId('sync-indicator-actions');
      const rowStyle = StyleSheet.flatten(row.props.style);
      const banner = StyleSheet.flatten(ui.getByTestId('sync-indicator-banner').props.style);
      const halfRow = (320 - 2 * banner.paddingHorizontal - rowStyle.gap) / 2;
      expect(rowStyle.flexDirection).toBe('row');
      const [saved, action] = within(row).getAllByRole('button');
      expect(saved.props.accessibilityLabel).toBe('Открыть сохранённое');
      expect(action.props.accessibilityLabel).toBe('Проверить соединение');
      for (const button of [saved, action]) {
        const style = StyleSheet.flatten(button.props.style);
        expect(style.flexGrow).toBe(1);
        expect(style.minHeight).toBeGreaterThanOrEqual(44);
        expect(Math.max(style.minWidth, style.flexBasis)).toBeLessThanOrEqual(halfRow);
      }
    } finally {
      scale.mockRestore();
    }
  });

  it('offers an accessible one-shot check and refuses duplicate taps while waiting (#4543)', async () => {
    let finish!: (value: 'offline') => void;
    mockRefresh.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const ui = await render(<BottomChromeInsetProvider measuredHeight={0}><SyncIndicator /></BottomChromeInsetProvider>);
    const action = ui.getByRole('button', { name: 'Проверить соединение' });
    await fireEvent.press(action);
    const pending = ui.getByRole('button', { name: 'Проверяется соединение…' });
    expect(pending.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    const progress = ui.getByTestId('sync-indicator-progress');
    expect(progress.props.children).toBe('Проверяется соединение…');
    expect(progress.props.accessible).toBe(false);
    await fireEvent.press(ui.getByRole('button', { name: 'Открыть сохранённое' }));
    expect(mockPush).toHaveBeenCalledWith('/offline');
    await fireEvent.press(pending);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    await act(async () => { finish('offline'); });
    expect(ui.queryByTestId('sync-indicator-progress')).toBeNull();
    expect(ui.getByText('Соединение пока не восстановлено.')).toBeTruthy();
    await fireEvent.press(ui.getByRole('button', { name: 'Проверить соединение' }));
    expect(mockRefresh).toHaveBeenCalledTimes(2);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('does not add native offline chrome on web', async () => {
    const originalOS = Platform.OS;
    try {
      Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
      expect(await (await render(<SyncIndicator />)).toJSON()).toBeNull();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    }
  });
});
