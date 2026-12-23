import { Platform, View, Text, Linking } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { restoreWindowStubs, stubWindowProperty } from '../../helpers/windowStubs';

import { createRef, type ComponentProps } from 'react';
import { useQuery } from '@tanstack/react-query';
import { i18n } from '@/i18n';
import { TravelPointsBlock } from '@/components/travel/details/sections/TravelPointsBlock';
import PointListRow from '@/components/travel/PointListRow';
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore';

const mockUnifiedCard = jest.fn((props: any) => (
  <View testID="unified-card-mock">
    <Text testID="card-title">{props.title}</Text>
    <Text testID="card-meta">{props.metaText}</Text>
    {props.leftTopSlot}
    {props.rightTopSlot}
    {props.contentSlot}
  </View>
));

jest.mock('@/components/ui/UnifiedTravelCard', () => ({
  __esModule: true,
  default: (props: any) => mockUnifiedCard(props),
}));

const mockImageCardMedia = jest.fn((_props: any) => <View testID="row-thumb-image" />);

jest.mock('@/components/ui/ImageCardMedia', () => ({
  __esModule: true,
  default: (props: any) => mockImageCardMedia(props),
}));

jest.mock('@/context/AuthContext', () => ({
  __esModule: true,
  useAuth: () => ({
    isAuthenticated: true,
    authReady: true,
  }),
}));

// #4357: хозяин сообщения о доступе к точке — отдельный сценарий (TravelPointAccessReportHost.test).
jest.mock('@/components/travel/details/travelPageDeferredWidgets', () => ({
  TravelPointAccessReportHost: () => null,
}));

const mockInvalidate = jest.fn();
jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn(() => ({
    data: null,
    isLoading: false,
    error: null,
  })),
  // Заглушка клиента должна отвечать на всё, что дерево реально дёргает:
  // #1709 добавил чтение признака полноты коллекции прямо на рендере.
  useQueryClient: () => ({
    invalidateQueries: mockInvalidate,
    getQueryData: jest.fn(() => undefined),
    setQueryData: jest.fn(),
    cancelQueries: jest.fn(async () => undefined),
    ensureQueryData: jest.fn(async () => []),
  }),
}));

jest.mock('@/api/misc', () => ({
  fetchFilters: jest.fn(async () => ({
    categoryTravelAddress: [],
  })),
}));

jest.mock('@/api/userPoints', () => ({
  userPointsApi: {
    createPoint: jest.fn(async () => ({ id: 1 })),
  },
}));

import PointList from '@/components/travel/PointList';

jest.mock('expo-clipboard', () => ({
  __esModule: true,
  setStringAsync: jest.fn(async () => true),
}));

const basePoint = {
  id: '1',
  address: 'Test address',
  coord: '50.0,20.0',
  travelImageThumbUrl: 'https://example.com/img.jpg',
  categoryName: 'Category',
  description: 'desc',
} satisfies ComponentProps<typeof PointList>['points'][number];

const rowStyles = {
  listRow: {},
  listRowPressable: {},
  listRowThumb: {},
  listRowThumbPlaceholder: {},
  listRowInfo: {},
  listRowHeader: {},
  listRowBullet: {},
  listRowBulletText: {},
  listRowTitle: {},
  listRowCoordChip: {},
  listRowCoordText: {},
  listRowCategory: {},
  listRowActions: {},
  listRowIconBtn: {},
  listRowNavigationMenu: {},
  listRowAddBtn: {},
  listRowAddBtnText: {},
  addButtonPressed: {},
  addButtonDisabled: {},
};

describe('PointList (web coordinates list uses popup template)', () => {
  afterEach(() => {
    restoreWindowStubs();
  });

  it('filters local names, authored aliases and actual types in both modes and can reset', async () => {
    const prevOs = Platform.OS;
    (Platform as any).OS = 'web';
    try {
      const points = [
        { ...basePoint, address: 'Чёрное озеро', categoryName: 'Озеро' },
        { ...basePoint, id: '2', address: 'Юцковский родник / Юцкоўская крыніца', categoryName: 'Родник' },
        { ...basePoint, id: '3', address: 'Туристическая поляна', categoryName: 'Река' },
      ];
      const { getByLabelText, getByText, getAllByText, queryByText } = await render(
        <TravelPointsBlock
          anchors={{ points: createRef() } as any}
          handlePointCardPress={jest.fn()}
          styles={{}}
          travel={{ id: 638, travelAddress: points } as any}
        />,
      );
      const search = getByLabelText('Найти место по названию или типу');
      await fireEvent.changeText(search, 'черное');
      expect(getAllByText('Чёрное озеро').length).toBeGreaterThan(0);
      expect(queryByText('Туристическая поляна')).toBeNull();

      await fireEvent.press(getByLabelText('Список'));
      expect(getAllByText('Чёрное озеро').length).toBeGreaterThan(0);
      await fireEvent.changeText(search, 'юцкоўская');
      expect(getAllByText('Юцковский родник / Юцкоўская крыніца').length).toBeGreaterThan(0);
      await fireEvent.changeText(search, 'река');
      expect(getAllByText('Туристическая поляна').length).toBeGreaterThan(0);
      expect(getByText('3')).toBeTruthy();
      expect(queryByText('Чёрное озеро')).toBeNull();

      await fireEvent.changeText(search, 'пляж');
      expect(getByText('Места не найдены')).toBeTruthy();
      await fireEvent.press(getByLabelText('Очистить'));
      expect(getAllByText('Чёрное озеро').length).toBeGreaterThan(0);
      expect(getAllByText('Туристическая поляна').length).toBeGreaterThan(0);
    } finally {
      (Platform as any).OS = prevOs;
    }
  });

  it('does not reannounce old Show More results after searching and clearing', async () => {
    const prevOs = Platform.OS;
    (Platform as any).OS = 'web';
    try {
      const travelAddress = Array.from({ length: 21 }, (_, index) => ({
        ...basePoint, id: String(index + 1), address: index === 0 ? 'Родник' : 'Озеро ' + index,
      }));
      const view = await render(<TravelPointsBlock
        anchors={{ points: createRef() } as any}
        handlePointCardPress={jest.fn()}
        styles={{}}
        travel={{ id: 638, travelAddress } as any}
      />);
      const search = view.getByLabelText('Найти место по названию или типу');
      await fireEvent.press(view.getByLabelText('Список'));
      const priorAnnouncement = /Показана ещё 1 точка/;
      await fireEvent.press(view.getByTestId('travel-points-show-more'));
      expect(view.getByText(priorAnnouncement)).toBeTruthy();
      await fireEvent.changeText(search, 'родник');
      expect(view.queryByText(priorAnnouncement)).toBeNull();
      expect(view.queryByText('Озеро 20')).toBeNull();
      await fireEvent.press(view.getByLabelText('Очистить'));
      expect(view.getByText('Озеро 20')).toBeTruthy();
      expect(view.queryByText(priorAnnouncement)).toBeNull();
    } finally {
      (Platform as any).OS = prevOs;
    }
  });

  it('keeps the original category searchable alongside the displayed reference translation', async () => {
    const prevOs = Platform.OS;
    const prevLocale = i18n.language;
    (Platform as any).OS = 'web';
    const query = jest.mocked(useQuery);
    const previousImpl = query.getMockImplementation();
    query.mockImplementation((options: any) => ({
      data: options?.queryKey?.[1] === 'en'
        ? [{ id: '12', name: 'Spring' }]
        : [{ id: '12', name: 'Родник' }],
      isLoading: false,
      error: null,
    } as any));
    try {
      await i18n.changeLanguage('en');
      const points = [
        { ...basePoint, address: 'Святые Криницы', categoryName: 'Родник', categoryIds: ['12'] },
        { ...basePoint, id: '2', address: 'Туристическая поляна', categoryName: 'Река' },
      ];
      const view = await render(<TravelPointsBlock
        anchors={{ points: createRef() } as any}
        handlePointCardPress={jest.fn()}
        styles={{}}
        travel={{ id: 638, travelAddress: points } as any}
      />);
      const search = view.getByLabelText('Find a place by name or type');
      await fireEvent.press(view.getByLabelText('List'));
      await fireEvent.changeText(search, 'spring');
      expect(view.getByText('Showing 1 of 2')).toBeTruthy();
      expect(view.getByText('Spring')).toBeTruthy();
      expect(view.queryByText('Туристическая поляна')).toBeNull();
      await fireEvent.changeText(search, 'родник');
      expect(view.getByText('Showing 1 of 2')).toBeTruthy();
      expect(view.getByText('Spring')).toBeTruthy();
      expect(view.getByText('Святые Криницы')).toBeTruthy();
    } finally {
      if (previousImpl) query.mockImplementation(previousImpl);
      await i18n.changeLanguage(prevLocale);
      (Platform as any).OS = prevOs;
    }
  });

  it('identifies repeated coordinate actions by place in the web list', async () => {
    const prevOs = Platform.OS;
    (Platform as any).OS = 'web';
    try {
      const points = [
        { ...basePoint, address: 'North Plaza' },
        { ...basePoint, id: '2', address: 'South Garden' },
      ];
      const { getByLabelText, getAllByText, queryByLabelText } = await render(<PointList points={points} />);
      await fireEvent.press(getByLabelText('Список'));

      for (const action of ['Скопировать координаты', 'Навигация', 'Мои точки']) {
        expect(getByLabelText(`${action}: North Plaza`)).toBeTruthy();
        expect(getByLabelText(`${action}: South Garden`)).toBeTruthy();
        expect(queryByLabelText(action)).toBeNull();
      }
      expect(getAllByText('Навигация')).toHaveLength(2);
      expect(getAllByText('Мои точки')).toHaveLength(2);
    } finally {
      (Platform as any).OS = prevOs;
    }
  });

  it('reveals a selected point beyond the first page in the quick list and clears the previous selection', async () => {
    const prevOs = Platform.OS;
    (Platform as any).OS = 'web';
    const points = Array.from({ length: 22 }, (_, index) => ({
      ...basePoint,
      id: String(index + 1),
      address: `Place ${index + 1}`,
    }));

    try {
      const { getByTestId, getByLabelText, queryByTestId, rerender } = await render(
        <PointList points={points} selectedPointId={1} />
      );
      await fireEvent.press(getByLabelText('Список'));
      expect(getByTestId('travel-point-row-1').props.accessibilityState).toEqual({ selected: true });
      expect(queryByTestId('travel-point-row-22')).toBeNull();

      await rerender(<PointList points={points} selectedPointId={22} />);
      expect(getByTestId('travel-point-row-1').props.accessibilityState).toBeUndefined();
      expect(getByTestId('travel-point-row-22').props.accessibilityState).toEqual({ selected: true });
    } finally {
      (Platform as any).OS = prevOs;
    }
  });

  it('shows point cards by default and keeps preview available after collapse', async () => {
    const prevOs = Platform.OS;
    (Platform as any).OS = 'web';

    const points = [
      { ...basePoint, id: '1', address: 'A', coord: '50.0,20.0' },
      { ...basePoint, id: '2', address: 'B', coord: '51.0,21.0' },
      { ...basePoint, id: '3', address: 'C', coord: '52.0,22.0' },
      { ...basePoint, id: '4', address: 'D', coord: '53.0,23.0' },
    ];

    const { getByLabelText, getByText, queryByText } = await render(
      <PointList points={points as any} baseUrl="https://example.com/travel-page" />
    );

    expect(getByText('4 точки')).toBeTruthy();
    expect(getByText('Карточки точек')).toBeTruthy();
    expect(getByLabelText('Карточки')).toBeTruthy();
    expect(getByLabelText('Список')).toBeTruthy();
    expect(queryByText('+ ещё 1')).toBeNull();

    await fireEvent.press(getByLabelText('Список'));
    expect(getByText('Быстрый список точек')).toBeTruthy();
    expect(getByText('A')).toBeTruthy();

    await fireEvent.press(getByLabelText(/Скрыть карточки точек/));
    expect(getByText('+ ещё 1')).toBeTruthy();
    expect(getByText('Открыть список: 4 точки')).toBeTruthy();

    (Platform as any).OS = prevOs;
  });

  // #1182: сериализатор отдаёт голый `https://metravel.by/address-image/` для
  // точки без фото. Раньше строка считалась картинкой, и каждая отрисовка ряда
  // уходила в гарантированный 404 перед показом плейсхолдера.
  it('renders the placeholder instead of requesting a bare media endpoint thumb', async () => {
    const prevOs = Platform.OS;
    (Platform as any).OS = 'web';
    mockImageCardMedia.mockClear();

    const points = [
      { ...basePoint, id: '1', address: 'Без фото', travelImageThumbUrl: 'https://metravel.by/address-image/' },
      { ...basePoint, id: '2', address: 'С фото', travelImageThumbUrl: 'https://metravel.by/address-image/7/x.jpg' },
    ];

    const { getByLabelText, queryAllByTestId } = await render(
      <PointList points={points as any} baseUrl="https://example.com/travel-page" />
    );
    await fireEvent.press(getByLabelText('Список'));

    const requested = mockImageCardMedia.mock.calls.map(([props]: any[]) => String(props.src));
    expect(requested.some((src) => src.includes('/address-image/7/x.jpg'))).toBe(true);
    expect(requested.some((src) => /\/address-image\/(\?|$)/.test(src))).toBe(false);
    expect(queryAllByTestId('row-thumb-image')).toHaveLength(1);

    (Platform as any).OS = prevOs;
  });

  it('uses non-button web row semantics while preserving row activation', async () => {
    const prevOs = Platform.OS;
    (Platform as any).OS = 'web';

    const onOpenMap = jest.fn();
    const onCardPress = jest.fn();

    const { getByLabelText } = await render(
      <PointListRow
        point={{ id: '1', address: 'A', coord: '50.0,20.0' }}
        index={0}
        colors={{ primary: '#f97316', textMuted: '#64748b' }}
        onCopy={jest.fn()}
        onShare={jest.fn()}
        onOpenMap={onOpenMap}
        onCardPress={onCardPress}
        styles={rowStyles}
      />,
    );

    const row = getByLabelText('Открыть место: A');
    expect(row.type).toBe('View');
    expect(row.props.role).toBeUndefined();
    expect(row.props.accessibilityRole).toBeUndefined();
    expect(row.props['aria-label']).toBe('Открыть место: A');
    expect(row.props.tabIndex).toBe(0);

    const currentTarget = { nodeType: 1 };
    await fireEvent(row, 'click', {
      currentTarget,
      target: { closest: () => null },
    });
    expect(onCardPress).toHaveBeenCalledTimes(1);

    await fireEvent(row, 'keyDown', {
      key: 'Enter',
      preventDefault: jest.fn(),
      currentTarget,
      target: { closest: () => null },
    });
    expect(onCardPress).toHaveBeenCalledTimes(2);

    await fireEvent(row, 'click', {
      currentTarget,
      target: { closest: () => ({ nodeType: 1 }) },
    });
    expect(onCardPress).toHaveBeenCalledTimes(2);
    expect(onOpenMap).not.toHaveBeenCalled();

    (Platform as any).OS = prevOs;
  });

  it('renders the point action tiles (copy/share/article/nav) on web', async () => {
    const prevOs = Platform.OS;
    (Platform as any).OS = 'web';

    const openSpy = jest.fn();
    stubWindowProperty('open', openSpy);

    const writeText = jest.fn(() => Promise.resolve());
    stubWindowProperty('navigator', Object.create(window.navigator, { clipboard: { value: { writeText } } }));

    jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(false as any);
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as any);

    const baseUrl = 'https://example.com/travel-page';

    // #841: the «Открыть статью» tile is shown only when the point links to a
    // DIFFERENT article than the current travel (baseUrl). Give it a distinct
    // articleUrl so the tile renders; a bare baseUrl fallback is now hidden.
    const { getByLabelText } = await render(
      <PointList
        points={[{ ...basePoint, articleUrl: 'https://example.com/other-article' } as any]}
        baseUrl={baseUrl}
      />
    );

    // Compact popup-aligned points card: copy / share / article stay as direct
    // tiles, while the individual map-app links collapse behind the «Навигация и
    // действия» overflow sheet — open it, then assert the map links resolve.
    expect(getByLabelText('Скопировать координаты: Test address')).toBeTruthy();
    expect(getByLabelText('Поделиться в Telegram')).toBeTruthy();
    expect(getByLabelText('Открыть статью')).toBeTruthy();
    expect(getByLabelText('Навигация и действия: Test address')).toBeTruthy();

    // Each sheet action closes the sheet on press, so re-open it before the next.
    let activationTime = 0;
    // Each logical click has its own timestamp; the default synthetic timestamp
    // is identical, which the card correctly treats as a duplicate delivery.
    const openMapSheet = async () => await fireEvent.press(getByLabelText('Навигация и действия: Test address'), { timeStamp: ++activationTime });

    await openMapSheet();
    await fireEvent.press(getByLabelText('Открыть в Google Maps'));
    return waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith(
        'https://www.google.com/maps/search/?api=1&query=50,20',
        '_blank',
        'noopener'
      );
    }).then(async () => {
      await openMapSheet();
      await fireEvent.press(getByLabelText('Открыть в Apple Maps'));
      return waitFor(() => {
        expect(openSpy).toHaveBeenCalledWith('https://maps.apple.com/?q=50%2C20', '_blank', 'noopener');
      });
    }).then(async () => {
      await openMapSheet();
      await fireEvent.press(getByLabelText('Открыть в Яндекс Картах'));
      return waitFor(() => {
        expect(openSpy).toHaveBeenCalledWith(
          'https://yandex.ru/maps/?pt=20%2C50&z=16&l=map',
          '_blank',
          'noopener'
        );
      });
    }).then(async () => {
      await openMapSheet();
      await fireEvent.press(getByLabelText('Открыть в OpenStreetMap'));
      return waitFor(() => {
        expect(openSpy).toHaveBeenCalledWith(
          'https://www.openstreetmap.org/?mlat=50&mlon=20#map=16/50/20',
          '_blank',
          'noopener'
        );
      });
    }).then(async () => {
      await fireEvent.press(getByLabelText('Скопировать координаты: Test address'));
      return waitFor(() => {
        expect(writeText).toHaveBeenCalledWith(basePoint.coord);
      });
    }).then(async () => {
      await fireEvent.press(getByLabelText('Поделиться в Telegram'));
      return waitFor(() => {
        const calls = openSpy.mock.calls.map((c: any[]) => String(c?.[0] ?? ''));
        expect(calls.some((v: string) => /^(tg:\/\/|https:\/\/t\.me\/share\/url\?url=)/.test(v))).toBe(true);
      }).then(async () => {
        await fireEvent.press(getByLabelText('Открыть статью'));
        return waitFor(() => {
          // #841: opens the point's own (distinct) article, not the current travel.
          expect(openSpy).toHaveBeenCalledWith(
            'https://example.com/other-article',
            '_blank',
            'noopener'
          );
        }).then(() => {
          (Platform as any).OS = prevOs;
        });
      });
    });
  });

  it('sends photo in payload when adding point to user points', async () => {
    const prevOs = Platform.OS;
    Platform.OS = 'web';
    resetAuthStoreForTests();
    useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '7' });
    try {
      const mockCreatePoint = require('@/api/userPoints').userPointsApi.createPoint as jest.Mock;
      mockCreatePoint.mockClear();
      mockCreatePoint.mockImplementationOnce(async (_payload, beforeFetch) => {
        beforeFetch();
        return { id: 1 };
      });

      const { getAllByLabelText, unmount } = await render(
        <PointList points={[basePoint]} baseUrl="https://example.com/travel-page" travelName="T" />
      );

      // ♥ на фото точки = сохранить её в «Мои точки» (08.11.2026).
      const addButtons = getAllByLabelText('Сохранить в «Мои точки»: Test address');
      await fireEvent.press(addButtons[0]);

      await waitFor(() => {
        expect(mockCreatePoint).toHaveBeenCalledTimes(1);
      });

      expect(mockCreatePoint).toHaveBeenCalledWith(expect.objectContaining({
        photo: basePoint.travelImageThumbUrl, latitude: 50, longitude: 20,
      }), expect.any(Function));
      await unmount();
    } finally {
      resetAuthStoreForTests();
      Platform.OS = prevOs;
    }
  });
});
