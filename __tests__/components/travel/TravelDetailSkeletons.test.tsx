import { within } from '@testing-library/react-native'
import React from 'react';
import { render } from '@testing-library/react-native';

import {
  DescriptionSkeleton,
  FooterSectionSkeleton,
  MapSkeleton,
  PointListSkeleton,
  SectionSkeleton,
  VideoSkeleton,
} from '@/components/travel/TravelDetailSkeletons';
import { SidebarSectionSkeleton } from '@/components/travel/NearTravelListSkeleton';
import { Platform, StyleSheet } from 'react-native';
import TravelTmlRound from '@/components/travel/TravelTmlRound';
import { createTravelTmlRoundStyles, TRAVEL_TML_ROUND_IMAGE_HEIGHT } from '@/components/travel/TravelTmlRound.styles';
import { getThemedColors } from '@/constants/designSystem';
import type { Travel } from '@/types/types';

// We only care about the structure and the sizing invariants.
// Mock SkeletonLoader to make counting deterministic.
jest.mock('@/components/ui/SkeletonLoader', () => {
  const React = require('react');
  const { View } = require('react-native');

  return {
    __esModule: true,
    SkeletonLoader: ({ testID, width, height, borderRadius, style }: any) =>
      React.createElement(View, {
        testID: testID ?? 'skeleton-loader',
        width,
        height,
        borderRadius,
        style,
      }),
  };
});

jest.mock('@/hooks/useResponsive', () => ({
  ...jest.requireActual('@/hooks/useResponsive'),
  useResponsiveWidth: () => 390,
}));

describe('TravelDetailSkeletons', () => {
  it('DescriptionSkeleton reserves stable space', async () => {
    const { getByTestId, queryAllByTestId } = await render(<DescriptionSkeleton />);
    expect(queryAllByTestId('skeleton-loader')).toHaveLength(0);

    const reserved = getByTestId('travel-details-description-reserved');
    const flattened = StyleSheet.flatten(reserved.props.style);
    expect(typeof flattened.height).toBe('number');
    expect(flattened.height).toBeGreaterThan(0);
  });

  it('MapSkeleton renders exactly one block', async () => {
    const { getAllByTestId } = await render(<MapSkeleton />);
    expect(getAllByTestId('skeleton-loader')).toHaveLength(1);
  });

  it('PointListSkeleton renders 3 point cards with expected loaders per card', async () => {
    const { getAllByTestId } = await render(<PointListSkeleton />);
    // per card: image + title + subtitle => 3 loaders
    expect(getAllByTestId('skeleton-loader')).toHaveLength(3 * 3);
  });

  it('sidebar placeholders use the actual card skeleton for near and popular', async () => {
    const { getAllByTestId } = await render(<SidebarSectionSkeleton />);
    const placeholders = getAllByTestId('travel-sidebar-round-card-skeleton', { includeHiddenElements: true });
    expect(placeholders).toHaveLength(2);
    const loaded = await render(<TravelTmlRound travel={{ id: 791, name: 'Маршрут', slug: 'route', travel_image_thumb_url: '' } as Travel} />);
    const styles = createTravelTmlRoundStyles(getThemedColors(false));
    const actualContainers = loaded.container.queryAll(node => node.type === 'View', { includeSelf: true })
      .filter(node => StyleSheet.flatten(node.props.style)?.height === 250);
    expect(actualContainers).toHaveLength(1);
    for (const placeholder of placeholders) {
      expect(StyleSheet.flatten(placeholder.props.style)).toEqual(styles.container);
      expect(StyleSheet.flatten(placeholder.props.style)).toEqual(StyleSheet.flatten(actualContainers[0].props.style));
      expect(within(placeholder).queryAllByTestId('skeleton-loader', { includeHiddenElements: true })[0].props.height).toBe(TRAVEL_TML_ROUND_IMAGE_HEIGHT);
    }
    expect(TRAVEL_TML_ROUND_IMAGE_HEIGHT).toBe(170);
  });

  it.each(['ios', 'android'] as const)('preserves the native %s mobile/desktop footer placeholder groups', async platform => {
    const descriptor = Object.getOwnPropertyDescriptor(Platform, 'OS')!
    Object.defineProperty(Platform, 'OS', { configurable: true, value: platform })
    try {
      const mobile = await render(<FooterSectionSkeleton isMobile />)
      expect(mobile.getAllByTestId('skeleton-loader')).toHaveLength(6)
      const desktop = await render(<FooterSectionSkeleton isMobile={false} />)
      expect(desktop.getAllByTestId('skeleton-loader')).toHaveLength(9)
    } finally {
      Object.defineProperty(Platform, 'OS', descriptor)
    }
  })

  it('VideoSkeleton renders exactly one block', async () => {
    const { getAllByTestId } = await render(<VideoSkeleton />);
    expect(getAllByTestId('skeleton-loader')).toHaveLength(1);
  });

  it('SectionSkeleton reserves stable space', async () => {
    const { getByTestId, queryAllByTestId } = await render(<SectionSkeleton lines={5} />);
    expect(queryAllByTestId('skeleton-loader')).toHaveLength(0);

    const reserved = getByTestId('travel-details-section-reserved');
    const flattened = StyleSheet.flatten(reserved.props.style);
    expect(typeof flattened.height).toBe('number');
    expect(flattened.height).toBeGreaterThan(0);
  });
});
