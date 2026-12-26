import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import ErrorDisplay from '@/components/ui/ErrorDisplay';
import { PixelRatio, Platform, StyleSheet } from 'react-native';
import { openExternalUrl } from '@/utils/externalLinks';
import { restoreWindowStubs, stubWindowProperty } from '../helpers/windowStubs';

jest.mock('@/utils/externalLinks', () => ({
  openExternalUrl: jest.fn(),
}));

const mockOpenExternalUrl = openExternalUrl as jest.MockedFunction<typeof openExternalUrl>;

// Mock Feather icons
jest.mock('@expo/vector-icons', () => ({
  Feather: ({ name, ...props }: any) => {
    const React = require('react');
    const { View } = require('react-native');
    return React.createElement(View, { testID: `feather-${name}`, ...props });
  },
}));

let openSpy: jest.Mock;

beforeEach(() => {
  openSpy = jest.fn();
  stubWindowProperty('open', openSpy);
});

afterEach(() => {
  restoreWindowStubs();
});

beforeEach(() => {
  mockOpenExternalUrl.mockClear();
});

// Mock __DEV__
(global as any).__DEV__ = true;

describe('ErrorDisplay', () => {
  it('should render with default title and message', async () => {
    const { toJSON } = await render(
      <ErrorDisplay message="Something went wrong" />
    );

    const tree = toJSON();
    expect(tree).toBeTruthy();
    const treeStr = JSON.stringify(tree);
    expect(treeStr).toContain('Что-то пошло не так');
    expect(treeStr).toContain('Something went wrong');
  });

  it('should render with custom title', async () => {
    const { toJSON } = await render(
      <ErrorDisplay 
        title="Custom Error"
        message="Error message"
      />
    );

    const tree = toJSON();
    const treeStr = JSON.stringify(tree);
    expect(treeStr).toContain('Custom Error');
  });

  it('should render error icon for error variant', async () => {
    const { getByTestId } = await render(
      <ErrorDisplay 
        message="Error"
        variant="error"
      />
    );

    expect(getByTestId('feather-alert-circle')).toBeTruthy();
  });

  it('should render warning icon for warning variant', async () => {
    const { getByTestId } = await render(
      <ErrorDisplay 
        message="Warning"
        variant="warning"
      />
    );

    expect(getByTestId('feather-alert-triangle')).toBeTruthy();
  });

  it('should render info icon for info variant', async () => {
    const { getByTestId } = await render(
      <ErrorDisplay 
        message="Info"
        variant="info"
      />
    );

    expect(getByTestId('feather-info')).toBeTruthy();
  });

  it('uses the shared row for the full labels and a compact optional dismiss action', async () => {
    const { getByTestId, getByRole, queryByText } = await render(
      <ErrorDisplay message="Error" onRetry={jest.fn()} onDismiss={jest.fn()} />,
    );
    expect(StyleSheet.flatten(getByTestId('error-display-actions').props.style)).toMatchObject({
      flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch',
    });
    for (const name of ['Попробовать снова', 'Связаться с поддержкой']) {
      const button = getByRole('button', { name });
      expect(StyleSheet.flatten(button.props.style)).toMatchObject({ flexGrow: 1, flexShrink: 1 });
    }
    const dismiss = getByRole('button', { name: 'Закрыть уведомление об ошибке' });
    expect(StyleSheet.flatten(dismiss.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 0 });
    expect(queryByText('Закрыть уведомление об ошибке')).toBeNull();
  });

  it('keeps the normal-font native pair within the card content width at 320 dp', async () => {
    const scale = jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(1);
    try {
      const { getByRole } = await render(<ErrorDisplay message="Error" onRetry={jest.fn()} />);
      const retry = StyleSheet.flatten(getByRole('button', { name: 'Попробовать снова' }).props.style);
      const support = StyleSheet.flatten(getByRole('button', { name: 'Связаться с поддержкой' }).props.style);
      // 16dp margins and 16dp padding on each side, with the shared 8dp gap.
      expect(Math.max(retry.minWidth, retry.flexBasis) + Math.max(support.minWidth, support.flexBasis) + 8)
        .toBeLessThanOrEqual(320 - 2 * (16 + 16));
    } finally {
      scale.mockRestore();
    }
  });

  it('does not render a stray actions row when all actions are absent', async () => {
    const { queryByTestId } = await render(<ErrorDisplay message="Error" showContact={false} />);
    expect(queryByTestId('error-display-actions')).toBeNull();
  });

  it('retains the network-specific warning, retry caption and accessible action', async () => {
    const onRetry = jest.fn();
    const { getByTestId, getByText, getByRole } = await render(
      <ErrorDisplay message="network request failed" onRetry={onRetry} />,
    );
    expect(getByTestId('feather-wifi-off')).toBeTruthy();
    expect(getByText('Повторить')).toBeTruthy();
    await fireEvent.press(getByRole('button', { name: 'Повторить попытку подключения' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('should call onRetry when retry button is pressed', async () => {
    const onRetry = jest.fn();
    const { getByRole } = await render(<ErrorDisplay message="Error" onRetry={onRetry} />);
    await fireEvent.press(getByRole('button', { name: 'Попробовать снова' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('should call onDismiss when dismiss button is pressed', async () => {
    const onDismiss = jest.fn();
    const { getByRole } = await render(<ErrorDisplay message="Error" onDismiss={onDismiss} />);
    await fireEvent.press(getByRole('button', { name: 'Закрыть уведомление об ошибке' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('should show contact button when showContact is true', async () => {
    const { toJSON } = await render(
      <ErrorDisplay 
        message="Error"
        showContact={true}
      />
    );

    const tree = toJSON();
    const treeStr = JSON.stringify(tree);
    expect(treeStr).toContain('Связаться с поддержкой');
  });

  it('should not show contact button when showContact is false', async () => {
    const { toJSON } = await render(
      <ErrorDisplay 
        message="Error"
        showContact={false}
      />
    );

    const tree = toJSON();
    const treeStr = JSON.stringify(tree);
    expect(treeStr).not.toContain('Связаться с поддержкой');
  });

  it('should show details in dev mode', async () => {
    (global as any).__DEV__ = true;
    const { toJSON } = await render(
      <ErrorDisplay 
        message="Error"
        details="Technical details"
      />
    );

    const tree = toJSON();
    const treeStr = JSON.stringify(tree);
    expect(treeStr).toContain('Technical details');
    expect(treeStr).toContain('Технические детали');
  });

  it('should not show details when not in dev mode', async () => {
    (global as any).__DEV__ = false;
    const { toJSON } = await render(
      <ErrorDisplay 
        message="Error"
        details="Technical details"
      />
    );

    const tree = toJSON();
    const treeStr = JSON.stringify(tree);
    expect(treeStr).not.toContain('Technical details');
  });

  it('should open support link when contact button is pressed', async () => {
    const originalPlatform = Platform.OS;
    Platform.OS = 'web';
    try {
      const { getByRole } = await render(<ErrorDisplay message="Error" showContact />);
      await fireEvent.press(getByRole('button', { name: 'Связаться с поддержкой' }));
      expect(mockOpenExternalUrl).toHaveBeenCalledWith('https://www.instagram.com/metravelby/');
      expect(openSpy).not.toHaveBeenCalled();
    } finally { Platform.OS = originalPlatform; }
  });
});
