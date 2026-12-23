import { getAllHosts } from '@/__tests__/helpers/hostQueries'
import React from 'react';
import { Dimensions, Platform } from 'react-native';
import { act, fireEvent, render as renderNative, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { SupportedLocale } from '@/i18n/config';
import { fetchFiltersCountryOptimized, fetchAllFiltersOptimized } from '@/api/miscOptimized';

import { PublicProfileTravelsTab, type ProfileLoadMoreResult } from '@/components/screens/profile/PublicProfileTravelsTab';
import Button from '@/components/ui/Button';
import { CARD_MEDIA_SLOT_RATIO } from '@/components/listTravel/travelListItemHelpers';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import type { Travel } from '@/types/types';

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => new Proxy({}, { get: () => '#334455' }),
}));

const mockUnifiedTravelCard = jest.fn<any, [any]>(() => null);

// Keep real Button/Pressable semantics, but retain the exact parent callback
// without deprecated RNTL internals or awaiting a deliberately deferred event.
jest.mock('@/components/ui/Button', () => {
  const actual = jest.requireActual('@/components/ui/Button');
  const ReactRuntime = require('react');
  return {...actual, __esModule:true, default:jest.fn((props:unknown) => ReactRuntime.createElement(actual.default,props))};
});
const getLoadMoreCallback = () => {
  const item = jest.mocked(Button).mock.calls.filter(([props]) => props.accessibilityLabel === 'Показать ещё путешествия автора').at(-1)?.[0];
  if (!item || typeof item.onPress !== 'function') throw new Error('load-more button missing');
  return item.onPress as () => unknown;
};

jest.mock('@/components/ui/UnifiedTravelCard', () => ({
  __esModule: true,
  default: (props: any) => mockUnifiedTravelCard(props),
}));

let mockLocale: SupportedLocale = 'ru';
jest.mock('@/i18n/useLocaleRevision', () => ({ useLocaleRevision: () => mockLocale }));
jest.mock('@/api/miscOptimized', () => ({ fetchFiltersCountryOptimized: jest.fn(), fetchAllFiltersOptimized: jest.fn() }));
const mockFetchCountries = jest.mocked(fetchFiltersCountryOptimized);
const render = (ui: React.ReactElement) => {
  const client = new QueryClient();
  return renderNative(ui, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
};

const searchProps = {
  searchText: '',
  onSearchChange: jest.fn(),
  hasNextPage: false,
  isLoadingMore: false,
};

describe('PublicProfileTravelsTab', () => {
  beforeEach(() => {
    mockUnifiedTravelCard.mockClear();
    mockLocale = 'ru';
    mockFetchCountries.mockReset().mockResolvedValue([{ country_id: 160, title_ru: 'Польша', country_code: 'PL' }, { country_id: 201, title_ru: 'Словакия', country_code: 'SK' }]);
  });

  it('loads more routes inside the profile instead of navigating away', async () => {
    const onLoadMore = jest.fn();
    const travel = { id: 1, name: 'Маршрут' } as Travel;
    const { getByRole, queryByText } = await render(
      <PublicProfileTravelsTab
        {...searchProps}
        hasNextPage
        travels={[travel]}
        total={13}
        isLoading={false}
        isError={false}
        isMobile={false}
        onOpenTravel={jest.fn()}
        onLoadMore={onLoadMore}
      />
    );

    await fireEvent.press(getByRole('button', { name: 'Показать ещё путешествия автора' }));

    expect(onLoadMore).toHaveBeenCalledTimes(1);
    expect(queryByText('Смотреть все (13)')).toBeNull();
  });

  it.each([
    ['en', 'Poland, Slovakia', 'Poland'],
    ['pl', 'Polska, Słowacja', 'Polska'],
    ['uk', 'Польща, Словаччина', 'Польща'],
    ['be', 'Польшча, Славакія', 'Польшча'],
    ['ru', 'Польша, Словакия', 'Польша'],
  ] as const)('localizes country metadata only on a fresh public profile (%s)', async (locale, both, single) => {
    mockLocale = locale;
    const travels = [
      { id: 21, cityName: 'Закопане', name: 'Авторское название', countryName: 'Польша, Словакия' },
      { id: 22, cityName: 'Краков', name: 'Краков: история автора', countryName: 'Польша' },
    ] as Travel[];
    await render(<PublicProfileTravelsTab {...searchProps} travels={travels} total={2} isLoading={false}
      isError={false} isMobile={false} onOpenTravel={jest.fn()} onLoadMore={jest.fn()} />);
    await waitFor(() => {
      expect(mockUnifiedTravelCard).toHaveBeenCalledWith(expect.objectContaining({ title: 'Авторское название', metaText: `Закопане · ${both}` }));
      expect(mockUnifiedTravelCard).toHaveBeenCalledWith(expect.objectContaining({ title: 'Краков: история автора', metaText: `Краков · ${single}` }));
    });
    expect(mockFetchCountries).toHaveBeenCalledTimes(locale === 'ru' ? 0 : 1);
    expect(fetchAllFiltersOptimized).not.toHaveBeenCalled();
  });

  it('заливает поля letterbox доминирующим цветом обложки, а не общим blurhash', async () => {
    // На web blurhash в подложку не идёт вовсе, поэтому один хардкоженый хеш
    // оставлял `contain`-фото автора без фона.
    const travel = {
      id: 2,
      name: 'Адршпашские скалы',
      companions: [9, 8],
      media: { cover: { id: 2, blurhash: 'LKO2:N%2Tw=w]~RBVZRi};RPxuwH', dominant_color: '#4d5a52' } },
    } as unknown as Travel;

    await render(
      <PublicProfileTravelsTab
        {...searchProps}
        travels={[travel]}
        total={1}
        isLoading={false}
        isError={false}
        isMobile
        onOpenTravel={jest.fn()}
        onLoadMore={jest.fn()}
      />
    );

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props.accessibilityLabel).toContain('С собакой. С ребёнком');
    expect(props.metaEndSlot).toBeTruthy();
    expect(props.mediaProps?.placeholderColor).toBe('#4d5a52');
    expect(props.mediaProps?.placeholderBlurhash).toBe('LKO2:N%2Tw=w]~RBVZRi};RPxuwH');
  });

  it('#1674: слот живёт на пропорции, а ширина растра — оценка СВЕРХУ', async () => {
    // Пиксельная высота при резиновой ширине карточки и была дефектом #1674:
    // квадратная обложка (мода прод-выдачи) вписывалась в низкий широкий бокс
    // и оставляла полосы `dominant_color` сверху и снизу.
    const travel = { id: 4, name: 'Слот' } as Travel;

    await render(
      <PublicProfileTravelsTab
        {...searchProps}
        travels={[travel]}
        total={1}
        isLoading={false}
        isError={false}
        isMobile
        onOpenTravel={jest.fn()}
        onLoadMore={jest.fn()}
      />
    );

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props.mediaAspectRatio).toBe(CARD_MEDIA_SLOT_RATIO);
    expect(props.imageHeight).toBeUndefined();

    // #1103: `mediaSlotWidth` идёт только в сайзинг растра, и занижение выбирает
    // мелкую ступень — фото становится мылом. Поэтому оценка обязана быть не
    // меньше реальной ширины карточки: на native это строка целиком за вычетом
    // собственных полей вкладки, на web — потолок `maxWidth` карточки.
    const nativeCardWidth = Dimensions.get('window').width - DESIGN_TOKENS.spacing.md * 2;
    expect(props.mediaSlotWidth).toBeGreaterThanOrEqual(
      Platform.OS === 'web' ? 460 : nativeCardWidth
    );
  });

  it('#1674: web-сетка не растягивает неполный последний ряд', async () => {
    // Замер в браузере (1700×900, 12 карточек, 5 колонок) ДО этой правки:
    // полные ряды 311.8×347.8, хвост из двух карточек — 460×496, то есть на
    // 42.6% выше. Пока высота медиа была приколочена 180 px, разница ширины не
    // читалась; с квадратным слотом высота следует за шириной и ряд рвётся.
    // Требование владельца из #1487 — ровная сетка одинаковых карточек,
    // поэтому web-раскладка обязана оставаться CSS Grid с равными колонками,
    // а не `flex-wrap` с `flexGrow`, который растягивает последний ряд.
    //
    // Jest по умолчанию исполняет native-ветку, поэтому web проверяется
    // подменой `Platform.OS` — тем же приёмом, что в
    // `__tests__/components/ui/UnifiedTravelCard.navigation.web.test.tsx`.
    const flatten = (style: any): Record<string, unknown> =>
      Array.isArray(style)
        ? style.filter(Boolean).reduce((acc, s) => ({ ...acc, ...flatten(s) }), {})
        : { ...(style ?? {}) };

    const renderGridStyle = async () => {
      const { container } = await render(
        <PublicProfileTravelsTab
          {...searchProps}
          travels={[{ id: 5, name: 'Сетка' } as Travel]}
          total={1}
          isLoading={false}
          isError={false}
          isMobile={false}
          onOpenTravel={jest.fn()}
          onLoadMore={jest.fn()}
        />
      );
      return getAllHosts(container, node => node.type === 'View')
        .map((node: any) => flatten(node.props?.style))
        .find((style: any) => style.flexWrap === 'wrap');
    };

    const originalPlatform = Platform.OS;
    try {
      (Platform as any).OS = 'web';
      const web = await renderGridStyle();
      expect(web).toBeDefined();
      expect(web!.display).toBe('grid');
      expect(String(web!.gridTemplateColumns)).toMatch(
        /^repeat\(auto-fill, minmax\(\d+px, 1fr\)\)$/
      );

      (Platform as any).OS = 'ios';
      const native = await renderGridStyle();
      expect(native).toBeDefined();
      // Native: одна карточка в строку, растягивать нечего — flex остаётся.
      expect(native!.display).toBeUndefined();
      expect(native!.flexDirection).toBe('row');
    } finally {
      (Platform as any).OS = originalPlatform;
    }
  });

  it('оставляет общий blurhash только когда у обложки нет ни хеша, ни цвета', async () => {
    const travel = { id: 3, name: 'Старый payload' } as Travel;

    await render(
      <PublicProfileTravelsTab
        {...searchProps}
        travels={[travel]}
        total={1}
        isLoading={false}
        isError={false}
        isMobile
        onOpenTravel={jest.fn()}
        onLoadMore={jest.fn()}
      />
    );

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props.mediaProps?.placeholderBlurhash).toBe('LEHL6nWB2yk8pyo0adR*.7kCMdnj');
    expect(props.mediaProps?.placeholderColor).toBeNull();
  });
});


test('#4854 announces only a successful committed appended page and preserves a distinct failure/end state', async () => {
  const rows = (n: number) => Array.from({length:n}, (_, i) => ({id:i+1,name:`Route ${i+1}`} as Travel));
  let finish!: (value: ProfileLoadMoreResult) => void;
  const onLoadMore = jest.fn(() => new Promise<ProfileLoadMoreResult>(resolve => { finish = resolve; }));
  const props = { ...searchProps, paginationScope: 'author-1', travels: rows(12), total:369,
    hasNextPage:true, isLoading:false,isError:false,isMobile:false,onOpenTravel:jest.fn(),onLoadMore };
  const view = await render(<PublicProfileTravelsTab {...props} />);
  expect(view.getByTestId('public-profile-loaded-count')).toHaveTextContent('Показано 12 из 369');
  expect(view.getByRole('button',{name:'Показать ещё путешествия автора'})).toBeTruthy();
  await act(async () => { void getLoadMoreCallback()(); });
  expect(onLoadMore).toHaveBeenCalledTimes(1);
  expect(view.getByTestId('public-profile-load-more-announcement').props.children).toBe('');
  await view.rerender(<PublicProfileTravelsTab {...props} isLoadingMore />);
  await act(() => finish({status:'success',loaded:24,added:12}));
  expect(view.getByTestId('public-profile-load-more-announcement').props.children).toBe('');
  await view.rerender(<PublicProfileTravelsTab {...props} travels={rows(24)} />);
  await waitFor(()=>expect(view.getByTestId('public-profile-load-more-announcement')).toHaveTextContent('Добавлено маршрутов: 12'));
  expect(view.getByTestId('public-profile-loaded-count')).toHaveTextContent('Показано 24 из 369');
  expect(view.getByRole('button',{name:'Показать ещё путешествия автора'})).toBeTruthy();
  await act(async () => { void getLoadMoreCallback()(); });
  expect(onLoadMore).toHaveBeenCalledTimes(2);
  await act(()=>finish({status:'error'}));
  await view.rerender(<PublicProfileTravelsTab {...props} travels={rows(24)} isLoadMoreError />);
  expect(view.getByTestId('public-profile-load-more-error')).toBeTruthy();
  expect(view.queryByTestId('public-profile-end-of-list')).toBeNull();
  expect(view.getByRole('button',{name:'Показать ещё путешествия автора'})).toBeTruthy();
  await act(async () => { void getLoadMoreCallback()(); });
  expect(onLoadMore).toHaveBeenCalledTimes(3);
  await view.rerender(<PublicProfileTravelsTab {...props} paginationScope="author-2" travels={rows(4)} total={4} hasNextPage={false} />);
  await act(()=>finish({status:'success',loaded:36,added:12}));
  expect(view.getByTestId('public-profile-end-of-list')).toBeTruthy();
  expect(view.getByTestId('public-profile-load-more-announcement')).not.toHaveTextContent('Добавлено маршрутов: 12');
});

// A retained callback must not recapture a later committed pagination scope.
test('#4854 retained load-more cannot fetch after an author change or focus reactivation', async () => {
  const onLoadMore = jest.fn(async (): Promise<ProfileLoadMoreResult> => ({status:'success',loaded:2,added:1}));
  const props = { ...searchProps, paginationScope: 'author-1', travels: [{id:1,name:'Route'} as Travel], total:5,
    hasNextPage:true,isLoading:false,isError:false,isMobile:false,onOpenTravel:jest.fn(),onLoadMore };
  const view = await render(<PublicProfileTravelsTab {...props} />);
  const stale = getLoadMoreCallback();
  await view.rerender(<PublicProfileTravelsTab {...props} paginationScope="author-2" />);
  await act(async () => { await stale(); });
  expect(onLoadMore).not.toHaveBeenCalled();
  const staleFocus = getLoadMoreCallback();
  await view.rerender(<PublicProfileTravelsTab {...props} paginationScope="author-2" isFocused={false} />);
  await view.rerender(<PublicProfileTravelsTab {...props} paginationScope="author-2" isFocused />);
  await act(async () => { await staleFocus(); });
  expect(onLoadMore).not.toHaveBeenCalled();
  await fireEvent.press(view.getByRole('button',{name:'Показать ещё путешествия автора'}));
  expect(onLoadMore).toHaveBeenCalledTimes(1);
});
