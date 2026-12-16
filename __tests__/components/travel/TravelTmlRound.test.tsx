import { render } from '@testing-library/react-native';
import { View } from 'react-native';

import type { Travel } from '@/types/types';
import TravelTmlRound from '@/components/travel/TravelTmlRound';

const mockUnifiedTravelCard = jest.fn((props: any) => (
  <View testID="unified-travel-card">
    {props.containerOverlaySlot}
    {props.contentSlot}
  </View>
));

jest.mock('@/components/ui/UnifiedTravelCard', () => ({
  __esModule: true,
  default: (props: any) => mockUnifiedTravelCard(props),
}));

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
  },
}));

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    backgroundSecondary: '#f4f4f5',
    borderLight: '#e4e4e7',
    overlay: 'rgba(0,0,0,0.72)',
    surface: '#ffffff',
    text: '#111827',
    textMuted: '#6b7280',
    textOnDark: '#ffffff',
    warning: '#f59e0b',
  }),
}));

jest.mock('@/utils/imageOptimization', () => ({
  buildVersionedImageUrl: (url: string) => url,
  getOptimalImageWidth: (width: number) => width,
  optimizeImageUrl: (url: string) => url,
}));

jest.mock('@/utils/shareTravel', () => ({
  shareTravel: jest.fn(),
}));

jest.mock('@expo/vector-icons/Feather', () => {
  const { Text } = require('react-native');

  return function MockFeather({ name }: { name: string }) {
    return <Text>{name}</Text>;
  };
});

describe('TravelTmlRound', () => {
  beforeEach(() => {
    mockUnifiedTravelCard.mockClear();
  });

  it('carries companion names on compact cards as well as their icons', async () => {
    const { getByLabelText } = await render(<TravelTmlRound travel={{ id: 3, name: 'Trip', companions: [9, 4] } as Travel} />)
    expect(getByLabelText('С собакой')).toBeTruthy()
    expect(getByLabelText('С ребёнком')).toBeTruthy()
    expect(mockUnifiedTravelCard.mock.calls.at(-1)?.[0].accessibilityLabel).toContain('С собакой. С ребёнком')
  })

  it('renders compact popular-card metadata: author, year, rating and views', async () => {
    const { getByText } = await render(
      <TravelTmlRound
        travel={{
          id: 42,
          slug: 'popular-route',
          name: 'Популярный маршрут',
          countryName: 'Беларусь',
          userName: 'Анна Иванова',
          year: '2024',
          rating: 5,
          countUnicIpView: '2400',
        } as any}
      />,
    );

    expect(getByText('Беларусь')).toBeTruthy();
    expect(getByText('Анна Иванова')).toBeTruthy();
    expect(getByText('2024')).toBeTruthy();
    expect(getByText('5,0')).toBeTruthy();
    // #1457: компактная единица берётся из локали (дефолт — русский)
    expect(getByText('2,4\u00a0тыс.')).toBeTruthy();
  });

  it('forwards webTouchAction so a horizontal rail keeps its swipe (#2367)', async () => {
    await render(<TravelTmlRound travel={{ id: 3, name: 'Rail card' } as any} webTouchAction="pan-x pan-y" />);
    expect(mockUnifiedTravelCard.mock.calls[0]?.[0]?.webTouchAction).toBe('pan-x pan-y');
  });

  it('omits a non-positive rating', async () => {
    const { queryByTestId } = await render(
      <TravelTmlRound
        travel={{
          id: 43,
          slug: 'unrated-route',
          name: 'Маршрут без оценки',
          countryName: 'Беларусь',
          rating: 0,
        } as any}
      />,
    );

    expect(queryByTestId('rating-meta')).toBeNull();
  });
});
