import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Keyboard, StyleSheet, View } from 'react-native';

import SidebarFilters from '@/components/listTravel/SidebarFilters';

jest.mock('@/components/listTravel/ModernFilters', () => {
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: () => <Text testID="modern-filters">filters</Text>,
  };
});

jest.mock('@/components/ui/ErrorDisplay', () => {
  const { Pressable, Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ message, onRetry, onDismiss }: { message: string; onRetry?: () => void; onDismiss?: () => void }) => (
      <>
        <Pressable testID="filters-error-retry" onPress={onRetry}>
          <Text>{message}</Text>
        </Pressable>
        {onDismiss ? (
          <Pressable testID="filters-error-dismiss" onPress={onDismiss}>
            <Text>close</Text>
          </Pressable>
        ) : null}
      </>
    ),
  };
});

const baseProps = {
  isMobile: false,
  filterGroups: [],
  filter: {},
  onSelect: jest.fn(),
  total: 0,
  isSuper: false,
  setSearch: jest.fn(),
  resetFilters: jest.fn(),
};

describe('SidebarFilters error state', () => {
  it('shows a readable filter error and retries the failed options query', async () => {
    const onRetry = jest.fn();
    const screen = await render(<SidebarFilters {...baseProps} isError onRetry={onRetry} />);

    expect(screen.queryByTestId('modern-filters')).toBeNull();
    expect(screen.getByText('Не удалось загрузить фильтры')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('filters-error-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps the normal filters UI when the query succeeds', async () => {
    const screen = await render(<SidebarFilters {...baseProps} />);

    expect(screen.getByTestId('modern-filters')).toBeTruthy();
    expect(screen.queryByTestId('filters-error-retry')).toBeNull();
  });

  it('lets mobile users close the full-screen error sheet', async () => {
    const onClose = jest.fn();
    const screen = await render(
      <SidebarFilters
        {...baseProps}
        isMobile
        isVisible
        isError
        onClose={onClose}
      />,
    );

    await fireEvent.press(screen.getByTestId('filters-error-dismiss'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the filter fields of the native sheet above an open keyboard (#5517)', async () => {
    const metrics = jest.spyOn(Keyboard, 'metrics').mockReturnValue({ screenX: 0, screenY: 367, width: 375, height: 300 });
    const measure = jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((callback) => callback(0, 0, 375, 667));
    try {
      const screen = await render(<SidebarFilters {...baseProps} isMobile isVisible onClose={jest.fn()} />);
      let host = screen.getByTestId('modern-filters').parent;
      while (host && StyleSheet.flatten(host.props.style)?.paddingBottom !== 300) host = host.parent;
      expect(host).toBeTruthy();
    } finally {
      metrics.mockRestore();
      measure.mockRestore();
    }
  });
});
