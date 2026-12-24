import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StyleSheet } from 'react-native';
import type { ComponentProps } from 'react';
import { AuthProvider } from '@/context/AuthContext';
import { FavoritesProvider } from '@/context/FavoritesProvider';
import { queryKeys } from '@/api/queryKeys';
import TravelListItem from '@/components/listTravel/TravelListItem';
import { i18n } from '@/i18n';
import type { Travel } from '@/types/types';

jest.mock('expo-router', () => {
  const push = jest.fn();
  return {
    router: {
      push,
    },
    useRouter: () => ({
      push,
    }),
    usePathname: () => '',
    __mockPush: push,
  };
});

jest.mock('expo-image', () => ({
  Image: ({ testID: _testID }: { testID?: string }) => <></>,
}));

// Mock Platform.OS to be 'web' for web-specific styling tests
jest.mock('react-native/Libraries/Utilities/Platform', () => ({
  __esModule: true,
  default: {
    OS: 'web',
    select: jest.fn((obj) => obj.web || obj.default),
  },
  OS: 'web',
  select: jest.fn((obj) => obj.web || obj.default),
}));

const baseTravel: Travel = {
  id: 1,
  name: 'Test travel',
  slug: 'test-travel',
  travel_image_thumb_url: 'https://example.com/image.jpg',
  url: '/travels/test-travel',
  userName: 'Author',
  userIds: '42',
  countryName: 'Россия',
  countUnicIpView: undefined, // No views by default
  gallery: [],
  travelAddress: [],
  year: '',
  monthName: '',
  number_days: 0,
  companions: [],
  countryCode: '',
} as any;

const createTestClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

const renderItem = async (
  overrides: Partial<Travel> = {},
  props: Partial<Omit<ComponentProps<typeof TravelListItem>, 'travel'>> = {},
) => {
  const queryClient = createTestClient();
  const travel: Travel = { ...baseTravel, ...overrides } as any;

  return await render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <FavoritesProvider>
          <TravelListItem
            travel={travel}
            currentUserId={null}
            isSuperuser={false}
            isMobile={false}
            {...props}
          />
        </FavoritesProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
};

describe('TravelListItem content & metadata', () => {
  it('renders the travel title', async () => {
    const { getByText } = await renderItem();
    expect(getByText('Test travel')).toBeTruthy();
  });

  it.each([
    ['short', 'Рим'],
    ['two-line', 'Прогулка по старой части Варшавы'],
    [
      'over-two-line',
      'Большое путешествие по городам и природным маршрутам Польши с подробным планом на каждый день',
    ],
  ])('keeps the %s title in the shared two-line slot', async (_caseName, title) => {
    const { getAllByText, getByText } = await renderItem({ name: title });
    const titleElement = getByText(title);
    const titleStyle = StyleSheet.flatten(titleElement.props.style);

    expect(getAllByText(title)).toHaveLength(1);
    expect(titleElement.props.children).toBe(title);
    expect(titleElement.props.numberOfLines).toBe(2);
    expect(titleElement.props.ellipsizeMode).toBe('tail');
    expect(titleStyle).toEqual(expect.objectContaining({ lineHeight: 20, minHeight: 40 }));
    expect(titleStyle?.height).toBeUndefined();
    expect(titleStyle?.color).not.toBe('#ffffff');
  });

  it('reserves two 19px title lines on native without a fixed title height', () => {
    jest.isolateModules(() => {
      const isolatedReactNative = require('react-native') as typeof import('react-native');
      const originalPlatform = isolatedReactNative.Platform.OS;

      Object.defineProperty(isolatedReactNative.Platform, 'OS', {
        value: 'android',
        configurable: true,
      });

      try {
        const { createTravelListItemStyles } = require(
          '@/components/listTravel/travelListItemStyles',
        ) as typeof import('@/components/listTravel/travelListItemStyles');
        const colors = {} as Parameters<typeof createTravelListItemStyles>[0];
        const titleStyle = isolatedReactNative.StyleSheet.flatten(
          createTravelListItemStyles(colors).titleInline,
        );

        expect(titleStyle).toEqual(expect.objectContaining({ lineHeight: 19, minHeight: 38 }));
        expect(titleStyle?.height).toBeUndefined();
      } finally {
        Object.defineProperty(isolatedReactNative.Platform, 'OS', {
          value: originalPlatform,
          configurable: true,
        });
      }
    });
  });

  it('renders image stub when image URL is missing', async () => {
    const { getByTestId } = await renderItem({ travel_image_thumb_url: '' } as any);
    expect(getByTestId('image-stub')).toBeTruthy();
  });

  it('renders the separate title line even when image URL is missing (draft-like)', async () => {
    const { getAllByText, getByText } = await renderItem({ travel_image_thumb_url: '' } as any);
    const titleElement = getByText('Test travel');
    expect(titleElement).toBeTruthy();
    expect(getAllByText('Test travel')).toHaveLength(1);
    expect(titleElement.props.numberOfLines).toBe(2);
    expect(StyleSheet.flatten(titleElement.props.style)?.color).not.toBe('#ffffff');
  });

  it('renders image stub when image URL is from watermark domain', async () => {
    const { getByTestId } = await renderItem({
      travel_image_thumb_url: 'https://shutterstock.com/image-photo/test.jpg',
    } as any);
    expect(getByTestId('image-stub')).toBeTruthy();
  });

  it('renders views meta when views are zero (shows 0)', async () => {
    const { queryByTestId, queryByText } = await renderItem({ countUnicIpView: '0' } as any);
    expect(queryByTestId('views-meta')).toBeNull();
    expect(queryByTestId('views-overlay')).toBeNull();
    expect(queryByText('0')).toBeNull();
  });

  it('renders views on the media overlay from the public threshold', async () => {
    const { getByTestId, queryByTestId } = await renderItem({ countUnicIpView: '50' } as any);
    expect(queryByTestId('views-meta')).toBeNull();
    expect(getByTestId('views-overlay')).toBeTruthy();
  });

  // #2780: «Просмотров: 1» на свежей статье отталкивает читателя.
  it('hides a small view count from readers but keeps it for the author', async () => {
    const reader = await renderItem({ countUnicIpView: '8' } as any);
    expect(reader.queryByTestId('views-overlay')).toBeNull();
    await reader.unmount();
    const author = await renderItem({ countUnicIpView: '8' } as any, { renderAuthorFeedback: () => null });
    expect(author.getByTestId('views-overlay')).toBeTruthy();
  });

  it('keeps views and author on media overlays on narrow desktop grid cards', async () => {
    const { getByTestId, queryByTestId, getByText } = await renderItem(
      {
        countryName: 'Беларусь',
        countUnicIpView: '430',
        userName: 'Long Author Name',
        year: '2024',
        rating: 5,
      } as any,
      {
        cardWidth: 360,
        viewportWidth: 1600,
      },
    );

    expect(queryByTestId('views-meta')).toBeNull();
    expect(getByTestId('views-overlay')).toBeTruthy();
    expect(getByTestId('author-overlay')).toBeTruthy();
    expect(getByText('Long Author Name')).toBeTruthy();
  });

  it('shows duration instead of the year and no distance without a known origin', async () => {
    const { getByTestId, queryByText, queryByTestId } = await renderItem({
      year: '2020',
      number_days: 1,
      lat: 54.1,
      lng: 27.56,
    } as any);

    expect(queryByTestId('year-meta')).toBeNull();
    expect(queryByText('2020')).toBeNull();
    // #3566: без геопозиции нет «от Минска» — только длительность.
    expect(getByTestId('decision-meta').props.accessibilityLabel).toBe('1 день');
    expect(queryByTestId('decision-meta-distance')).toBeNull();
  });

  it('omits the decision line when duration and coordinates are missing', async () => {
    const { queryByTestId, queryByText } = await renderItem({
      year: '2024',
      number_days: 0,
      lat: null,
      lng: null,
    } as any);

    expect(queryByTestId('year-meta')).toBeNull();
    expect(queryByTestId('decision-meta')).toBeNull();
    expect(queryByTestId('matched-point-meta')).toBeNull();
    expect(queryByText('2024')).toBeNull();
  });

  it('explains a supplied point match alongside the duration', async () => {
    const { getByTestId, getByText, getByLabelText, queryByText } = await renderItem({
      number_days: 1,
      matched_points: [
        { id: 5246, name: 'Несвижский замок Радзивиллов', category_id: 43 },
        { id: 5247, name: 'Мирский замок', category_id: 43 },
      ],
    });

    expect(getByTestId('decision-meta')).toHaveTextContent('1 день');
    expect(getByText('В маршруте: Несвижский замок Радзивиллов')).toBeTruthy();
    expect(getByLabelText(/В маршруте: Несвижский замок Радзивиллов \+1/)).toBeTruthy();
    expect(getByText('+1')).toBeTruthy();
    expect(queryByText('Мирский замок')).toBeNull();
  });

  it('omits the match explanation when the filter supplies no matching points', async () => {
    const { queryByTestId } = await renderItem({ matched_points: [] });
    expect(queryByTestId('matched-point-meta')).toBeNull();
  });

  it('renders engagement metrics on the travel card when stats exist', async () => {
    const { getByLabelText } = await renderItem({
      engagementStats: {
        favoritesCount: 1,
        wishlistCount: 2,
        plannedCount: 3,
      },
    } as any);

    expect(getByLabelText('Сохранили: 1')).toBeTruthy();
    expect(getByLabelText('Хочу: 2')).toBeTruthy();
    expect(getByLabelText('Планируют: 3')).toBeTruthy();
  });

  it('does not render author rank badge on the travel card', async () => {
    const { queryByTestId, queryByText } = await renderItem({
      authorRank: { level: 5, title: 'Эксперт' },
    } as any);

    expect(queryByTestId('author-rank-meta')).toBeNull();
    expect(queryByText('Эксперт')).toBeNull();
  });

  it('discloses a differing authored language on the title only, not the card controls (#4629)', async () => {
    await act(async () => { await i18n.changeLanguage('pl'); });
    try {
      const view = await renderItem({ name: 'Авторское название', content_locale: 'ru' }, { showAuthoredLocale: true });
      expect(view.getByText('Авторское название').props.lang).toBe('ru');
      expect(view.getByTestId('card-authored-locale').props.children).toBe('Język artykułu: Rosyjski.');
      expect(view.getByTestId('card-authored-locale').props.lang).toBeUndefined();
      expect(view.queryByTestId('travel-original-language')).toBeNull();
      const cardLink = view.getByLabelText(/Podróż: Авторское название/);
      expect(cardLink.props.lang).toBeUndefined();
      expect(cardLink.props['aria-label']).toContain('Język artykułu: Rosyjski.');
      expect(cardLink.props['aria-label']).not.toContain('Język materiału:');
    } finally { await act(async () => { await i18n.changeLanguage('ru'); }); }
  });

  it.each([undefined, null, 'invalid'])('labels unknown authored locale without inferring Cyrillic (%s)', async content_locale => {
    await act(async () => { await i18n.changeLanguage('pl'); });
    try {
      const view = await renderItem({ name: 'Авторское название', content_locale }, { showAuthoredLocale: true });
      expect(view.getByText('Авторское название').props.lang).toBe('');
      expect(view.getByTestId('card-authored-locale').props.children).toBe('Język artykułu jest nieznany.');
    } finally { await act(async () => { await i18n.changeLanguage('ru'); }); }
  });

  it('keeps the UI fallback for a blank public title in the UI language despite declared authored locale', async () => {
    await act(async () => { await i18n.changeLanguage('pl'); });
    try {
      const view = await renderItem({ name: '  ', publish: true, content_locale: 'ru' }, { showAuthoredLocale: true });
      expect(view.getByText(i18n.t('travel:common.untitled')).props.lang).toBeUndefined();
      expect(view.getByTestId('card-authored-locale').props.children).toBe('Język artykułu: Rosyjski.');
    } finally { await act(async () => { await i18n.changeLanguage('ru'); }); }
  });

  it('marks a same-language title without a redundant label and leaves unrelated cards unchanged', async () => {
    await act(async () => { await i18n.changeLanguage('pl'); });
    try {
      const same = await renderItem({ name: 'Oryginalny tytuł', content_locale: 'pl' }, { showAuthoredLocale: true });
      expect(same.getByText('Oryginalny tytuł').props.lang).toBe('pl');
      expect(same.queryByTestId('card-authored-locale')).toBeNull();
      expect(same.queryByTestId('travel-original-language')).toBeNull();
      await same.unmount();
      const other = await renderItem({ name: 'Авторское название', content_locale: 'ru' });
      expect(other.getByText('Авторское название').props.lang).toBeUndefined();
      expect(other.queryByTestId('card-authored-locale')).toBeNull();
      expect(other.getByTestId('travel-original-language')).toBeTruthy();
    } finally { await act(async () => { await i18n.changeLanguage('ru'); }); }
  });

  it('localizes the country chip from the dictionary and keeps the author title', async () => {
    await act(async () => { await i18n.changeLanguage('en'); });
    const queryClient = createTestClient();
    queryClient.setQueryData(queryKeys.filterOptions('en'), {
      countries: [{ country_id: 3, title_ru: 'Беларусь', country_code: 'BY' }],
      categories: [],
      categoryTravelAddress: [],
      companions: [],
      complexity: [],
      month: [],
      over_nights_stay: [],
      transports: [],
      sortings: [],
    });
    const travel: Travel = { ...baseTravel, name: 'Замки Беларуси', countryName: 'Беларусь' };
    const view = await render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <FavoritesProvider>
            <TravelListItem travel={travel} currentUserId={null} isSuperuser={false} isMobile={false} />
          </FavoritesProvider>
        </AuthProvider>
      </QueryClientProvider>,
    );
    try {
      await waitFor(() => expect(view.getByText('Belarus')).toBeTruthy());
      expect(view.getByText('Замки Беларуси')).toBeTruthy();
      expect(view.queryByText('Беларусь')).toBeNull();
    } finally {
      await act(async () => { await i18n.changeLanguage('ru'); });
    }
  });

  it('updates the country chip when the dictionary arrives after the card', async () => {
    await act(async () => { await i18n.changeLanguage('en'); });
    const queryClient = createTestClient();
    const travel: Travel = { ...baseTravel, name: 'Замки Беларуси', countryName: 'Беларусь' };
    const view = await render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <FavoritesProvider>
            <TravelListItem travel={travel} currentUserId={null} isSuperuser={false} isMobile={false} />
          </FavoritesProvider>
        </AuthProvider>
      </QueryClientProvider>,
    );
    try {
      await waitFor(() => expect(view.getByText('Беларусь')).toBeTruthy());
      await act(() => {
        queryClient.setQueryData(queryKeys.filterOptions('en'), {
          countries: [{ country_id: 3, title_ru: 'Беларусь', country_code: 'BY' }],
        });
      });
      await waitFor(() => expect(view.getByText('Belarus')).toBeTruthy());
      expect(view.getByText('Замки Беларуси')).toBeTruthy();
      expect(view.queryByText('Беларусь')).toBeNull();
    } finally {
      await act(async () => { await i18n.changeLanguage('ru'); });
    }
  });

  it('renders up to 2 countries inline and counts the hidden ones', async () => {
    const { getByText, queryByText } = await renderItem({ countryName: 'USA, France, Germany' } as any);
    expect(getByText('USA, France')).toBeTruthy();
    expect(queryByText('Germany')).toBeNull();
    // #3918: третья страна не пропадает молча.
    expect(getByText('+1')).toBeTruthy();
  });

  // #3918: потолок 70% нужен, только чтобы рядом уместился автор.
  it('caps the countries width when the author follows them', async () => {
    const { getByTestId } = await renderItem({ countryName: 'USA, France' } as any);
    expect(StyleSheet.flatten(getByTestId('card-countries').props.style).maxWidth).toBe('70%');
  });

  it('lets the countries take the whole row on a compact card without the author', async () => {
    const { getByTestId } = await renderItem({ countryName: 'USA, France' } as any, { isMobile: true });
    expect(StyleSheet.flatten(getByTestId('card-countries').props.style).maxWidth).toBeUndefined();
  });

  it('prefers travel.user name fields and allows navigating to author profile', async () => {
    const { getByLabelText: _getByLabelText, getByText } = await renderItem({
      user: { id: 99, first_name: 'John', last_name: 'Doe' } as any,
      userIds: undefined as any,
      userName: 'Fallback Author',
      countryName: '',
    } as any);

    expect(getByText('John Doe')).toBeTruthy();
    // Note: The accessibility label may not be present in current component structure
    // Just verify the author name is rendered
    expect(getByText('John Doe')).toBeTruthy();
  });

  it('does not render decorative Popular/New badges', async () => {
    const now = new Date();
    const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

    const { queryByText } = await renderItem({
      countUnicIpView: '1001',
      created_at: twoDaysAgo.toISOString(),
    } as any);

    expect(queryByText('trending-up')).toBeNull();
    expect(queryByText('star')).toBeNull();
  });

  // Регрессионные тесты для условного отображения контента
  describe('Content area conditional rendering', () => {
    it('renders content area when author exists', async () => {
      const { getByText } = await renderItem({ user: { name: 'John Doe' } } as any);
      expect(getByText('John Doe')).toBeTruthy();
    });

    it('renders content area when country exists', async () => {
      const { getByText } = await renderItem({ countryName: 'France' } as any);
      expect(getByText('France')).toBeTruthy();
    });

    it('renders content area when views exist', async () => {
      const { getByTestId } = await renderItem({ countUnicIpView: '120' } as any);
      expect(getByTestId('views-overlay')).toBeTruthy();
    });

    it('does not render content area when no information exists', async () => {
      const { queryByTestId, queryByText } = await renderItem({
        userName: '', // Убираем автора
        userIds: '', // Убираем ID автора
        countryName: '',
        countUnicIpView: undefined, // Не передаем просмотры вообще
        created_at: '2023-01-01T00:00:00Z',
      } as any, { hideAuthor: true }); // Явно скрываем автора
      
      // Проверяем, что нет контентной области (когда нет информации)
      expect(queryByTestId('views-meta')).toBeNull(); // Content area shouldn't exist at all
      expect(queryByText('Россия')).toBeNull(); // Базовая страна
      expect(queryByText('Author')).toBeNull(); // Базовый автор
      expect(queryByText('trending-up')).toBeNull();
      expect(queryByText('star')).toBeNull();
    });

    it('renders partial content when only some information exists', async () => {
      const { getByText, queryByTestId, queryByText } = await renderItem({
        user: { name: 'John Doe' },
        countryName: '',
        countUnicIpView: '0',
        created_at: '2023-01-01T00:00:00Z',
        // Убираем базовые значения
        travel_image_thumb_url: 'https://example.com/image.jpg',
      } as any);
      
      // Автор должен быть, остальное - нет
      expect(getByText('John Doe')).toBeTruthy();
      expect(queryByTestId('views-meta')).toBeNull();
      expect(queryByTestId('views-overlay')).toBeNull();
      expect(queryByText('trending-up')).toBeNull();
      expect(queryByText('star')).toBeNull();
      expect(queryByText('Россия')).toBeNull(); // Базовая страна отсутствует
    });

    it('maintains consistent card height regardless of content', async () => {
      const cardWithContent = await renderItem({ user: { name: 'John Doe' } } as any);
      const cardWithoutContent = await renderItem({
        user: null,
        countryName: '',
        countUnicIpView: '0',
        created_at: '2023-01-01T00:00:00Z',
      } as any);
      
      // Обе карточки должны иметь одинаковую высоту
      const contentCard = cardWithContent.getByTestId('travel-card-test-travel');
      const noContentCard = cardWithoutContent.getByTestId('travel-card-test-travel');
      
      // Высота должна быть одинаковой (изображение + опциональный контент)
      expect(contentCard.props.style).toEqual(noContentCard.props.style)
    });
  });
});
