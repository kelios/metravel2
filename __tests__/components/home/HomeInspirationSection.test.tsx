import { render, fireEvent } from '@testing-library/react-native';
import { useQuery } from '@tanstack/react-query';
import HomeInspirationSections from '@/components/home/HomeInspirationSections';

const mockPush = jest.fn();

jest.mock('@tanstack/react-query');
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/components/listTravel/RenderTravelItem', () => {
  return function MockRenderTravelItem() {
    return null;
  };
});

jest.mock('@/api/map');
jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn() }));

const mockUseQuery = useQuery as jest.MockedFunction<typeof useQuery>;

describe('HomeInspirationSections', () => {
  beforeEach(() => {
    mockUseQuery.mockImplementation(({ queryFn }: any) => {
      if (typeof queryFn === 'function') {
        void queryFn();
      }
      return { data: {}, isLoading: false } as any;
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders quick filter section', async () => {
    const { getByText } = await render(<HomeInspirationSections />);

    expect(getByText('Найдите маршрут под свой день')).toBeTruthy();
  });

  describe('Quick filter chips — FILTER_GROUPS', () => {
    it('renders quick filter section controls', async () => {
      const { getByText, getByLabelText } = await render(<HomeInspirationSections />);
      expect(getByText('Быстрый подбор')).toBeTruthy();
      expect(getByText('Найдите маршрут под свой день')).toBeTruthy();
      expect(getByLabelText('Открыть каталог')).toBeTruthy();
    });

    it('renders chip labels for each group', async () => {
      const { getByText } = await render(<HomeInspirationSections />);
      expect(getByText('Без ночлега')).toBeTruthy();
      expect(getByText('Лето')).toBeTruthy();
      expect(getByText('Карта до 60 км · по умолчанию от Минска')).toBeTruthy();
      expect(getByText('Озеро')).toBeTruthy();
      expect(getByText('Водопад')).toBeTruthy();
      expect(getByText('Квесты')).toBeTruthy();
      expect(getByText('Замок')).toBeTruthy();
    });

    it.each([
      ['Без ночлега', '/search?over_nights_stay=8'],
      ['До 100 км', '/map?radius=100'],
      ['Лето', '/search?month=6,7,8'],
      ['До 30 км', '/map?radius=30'],
      ['Карта до 60 км · по умолчанию от Минска', '/map?radius=60'],
      ['Озеро', '/search?categoryTravelAddress=84'],
      ['Гора', '/search?categoryTravelAddress=26'],
      ['Водопад', '/search?categoryTravelAddress=20'],
      ['Город', '/search?categories=19,20'],
      ['Квесты', '/quests'],
      ['Замок', '/search?categoryTravelAddress=43'],
    ])('navigates to %s filter link', async (label, expectedPath) => {
      const { getByLabelText } = await render(<HomeInspirationSections />);
      await fireEvent.press(getByLabelText(`Подбор ${label}`));
      expect(mockPush).toHaveBeenCalledWith(expectedPath);
    });

    it('does not keep previous filter params when another chip is pressed', async () => {
      const { getByLabelText } = await render(<HomeInspirationSections />);

      await fireEvent.press(getByLabelText('Подбор Город'));
      await fireEvent.press(getByLabelText('Подбор Без ночлега'));

      const lastPath = mockPush.mock.calls.at(-1)?.[0] as string;
      expect(lastPath).toBe('/search?over_nights_stay=8');
      expect(lastPath).not.toContain('categories=');
    });

    it('"Открыть каталог" button navigates to /search without filters', async () => {
      const { getByLabelText } = await render(<HomeInspirationSections />);
      await fireEvent.press(getByLabelText('Открыть каталог'));
      expect(mockPush).toHaveBeenCalledWith('/search');
    });
  });

  // #3573: «Случайный маршрут» ушёл из строки шапки в «Нет идей?» под быстрым подбором.
  it('"Нет идей?" opens a random route as a link and reports the click', async () => {
    const { sendAnalyticsEvent } = jest.requireMock('@/utils/analytics');
    const { getByText, getByLabelText } = await render(<HomeInspirationSections />);
    expect(getByText('Нет идей?')).toBeTruthy();
    const link = getByLabelText('Открыть случайный маршрут');
    expect(link.props.accessibilityRole).toBe('link');
    await fireEvent.press(link);
    expect(sendAnalyticsEvent).toHaveBeenCalledWith('HomeClick_RandomRoute', { source: 'home-no-ideas' });
    expect(mockPush).toHaveBeenCalledWith('/roulette');
  });
});
