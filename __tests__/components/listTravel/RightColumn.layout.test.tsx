import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@/hooks/useTheme';
import RightColumn from '@/components/listTravel/RightColumn';
import { getRightColumnVirtualizationConfig } from '@/components/listTravel/rightColumnModel';
import { SearchCatalogPageContext } from '@/components/listTravel/searchCatalogPageContext';

const mockFlashListProps = jest.fn();

jest.mock('@shopify/flash-list', () => {
  const React = require('react');
  const { View } = require('react-native');

  return {
    FlashList: React.forwardRef((props: any, ref: any) => {
      mockFlashListProps(props);
      const existingRefValue = ref && typeof ref === 'object' ? ref.current : null;
      React.useImperativeHandle(ref, () => ({
        ...existingRefValue,
        scrollToOffset: existingRefValue?.scrollToOffset ?? jest.fn(),
      }));

      return (
        <View testID={props.testID || 'flashlist-mock'}>
          {props.ListHeaderComponent ?? null}
          {Array.isArray(props.data)
            ? props.data.map((item: any, index: number) => (
                <React.Fragment key={`flashlist-item-${index}`}>
                  {props.renderItem?.({ item, index })}
                </React.Fragment>
              ))
            : null}
          {props.ListFooterComponent ?? null}
        </View>
      );
    }),
  };
});

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
  }),
}));

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
  }),
}));

jest.mock('@/components/common/ContributionBanner', () => {
  const { Text } = require('react-native');
  return function MockContributionBanner({ variant }: { variant: string }) {
    return <Text testID="contribution-footer">{variant}</Text>;
  };
});

jest.mock('@/components/mainPage/StickySearchBar', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  return function MockStickySearchBar(props: any) {
    return React.createElement(
      Pressable,
      {
        testID: 'sticky-search-bar-mock',
        onPress: props?.onToggleRecommendations,
      },
      React.createElement(Text, null, props?.search ?? '')
    );
  };
});

jest.mock('@/components/listTravel/RightColumn.parts', () => {
  const React = require('react');
  const { Text, View } = require('react-native');
  return {
    RecommendationsPlaceholder: () => React.createElement(
      View,
      { testID: 'recommendations-placeholder-mock' },
    ),
    RecommendationsTabs: () => React.createElement(
      Text,
      { testID: 'recommendations-tabs-mock' },
      'recommendations',
    ),
  };
});

jest.mock('@/components/ui/EmptyState', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return function MockEmptyState(props: any) {
    return React.createElement(Text, { testID: 'empty-state-mock' }, props?.title ?? 'empty');
  };
});

const renderWithProviders = async (ui: React.ReactElement) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>{children}</ThemeProvider>
    </QueryClientProvider>
  );

  return await render(ui, { wrapper: Wrapper });
};

describe('RightColumn layout invariants', () => {
  const travels: any[] = [
    { id: 1, name: 'A' },
    { id: 2, name: 'B' },
    { id: 3, name: 'C' },
    { id: 4, name: 'D' },
    { id: 5, name: 'E' },
  ];

  const renderItem = (t: any) => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, { testID: `travel-card-${String(t.id)}` }, t.name);
  };

  beforeEach(() => {
    mockFlashListProps.mockClear();
  });

  it('keeps one footer promotion and updates its destination between search and catalog', async () => {
    const props = {
      search: '', setSearch: jest.fn(), isRecommendationsVisible: false,
      handleRecommendationsVisibilityChange: jest.fn(), activeFiltersCount: 0,
      total: travels.length, contentPadding: 16, showInitialLoading: false,
      isError: false, showEmptyState: false, getEmptyStateMessage: null,
      travels, gridColumns: 1, isMobile: true, showNextPageLoading: false,
      refetch: jest.fn(), renderItem,
    };
    const view = await renderWithProviders(<RightColumn {...props} contributionBannerVariant="search" />);
    expect(view.getAllByTestId('contribution-footer')).toHaveLength(1);
    expect(view.getByText('search')).toBeTruthy();
    await view.rerender(<RightColumn {...props} contributionBannerVariant="author-catalog" />);
    expect(view.getAllByTestId('contribution-footer')).toHaveLength(1);
    expect(view.getByText('author-catalog')).toBeTruthy();
    expect(view.queryByText('search')).toBeNull();
  });

  it('puts the visible /search?page=N pointer last in the list footer, also before results load (#3335)', async () => {
    const { Text } = require('react-native');
    const props = {
      search: '', setSearch: jest.fn(), isRecommendationsVisible: false,
      handleRecommendationsVisibilityChange: jest.fn(), activeFiltersCount: 0,
      total: travels.length, contentPadding: 16, showInitialLoading: false,
      isError: false, showEmptyState: false, getEmptyStateMessage: null,
      travels, gridColumns: 1, isMobile: true, showNextPageLoading: false,
      refetch: jest.fn(), renderItem, contributionBannerVariant: 'search' as const,
    };
    const page = { page: 2, footer: <Text testID="catalog-page-pointer">page 2</Text>, dismiss: jest.fn() };
    const view = await renderWithProviders(
      <SearchCatalogPageContext.Provider value={page}><RightColumn {...props} /></SearchCatalogPageContext.Provider>
    );
    const pointer = view.getByTestId('catalog-page-pointer');
    const siblings = pointer.parent!.children;
    expect(siblings.at(-1)).toBe(pointer);
    expect(siblings.at(-2)).toBe(view.getByTestId('contribution-footer'));

    await view.rerender(
      <SearchCatalogPageContext.Provider value={page}>
        <RightColumn {...props} travels={[]} total={0} showInitialLoading />
      </SearchCatalogPageContext.Provider>
    );
    expect(view.getByTestId('catalog-page-pointer')).toBeTruthy();
    expect(view.queryByTestId('contribution-footer')).toBeNull();

    await view.rerender(<RightColumn {...props} />);
    expect(view.queryByTestId('catalog-page-pointer')).toBeNull();
    expect(view.getAllByTestId('contribution-footer')).toHaveLength(1);
  });

  it('keeps after-search content under the empty state and under loaded rows (#4110)', async () => {
    const { Text } = require('react-native');
    const props = {
      search: 'zzzzxyz', setSearch: jest.fn(), isRecommendationsVisible: false,
      handleRecommendationsVisibilityChange: jest.fn(), activeFiltersCount: 0,
      total: 0, contentPadding: 16, showInitialLoading: false,
      isError: false, showEmptyState: true, getEmptyStateMessage: null,
      travels: [] as typeof travels, gridColumns: 1, isMobile: true, showNextPageLoading: false,
      refetch: jest.fn(), renderItem, contributionBannerVariant: 'author-catalog' as const,
      listIntroContent: <Text testID="catalog-chips">chips</Text>,
      listAfterContent: <Text testID="catalog-hub">hub</Text>,
    };
    const view = await renderWithProviders(<RightColumn {...props} />);
    const emptyFlash = mockFlashListProps.mock.calls.at(-1)?.[0];
    const emptyFooter = await render(emptyFlash.ListFooterComponent);
    const emptyHeader = await render(emptyFlash.ListHeaderComponent);
    expect(emptyFooter.getByTestId('catalog-hub')).toBeTruthy();
    expect(emptyFooter.queryByTestId('catalog-chips')).toBeNull();
    expect(emptyFooter.queryByTestId('contribution-footer')).toBeNull();
    expect(emptyHeader.getByTestId('catalog-chips')).toBeTruthy();
    expect(emptyHeader.queryByTestId('catalog-hub')).toBeNull();

    await view.rerender(<RightColumn {...props} travels={travels} total={travels.length} showEmptyState={false} />);
    const loadedFlash = mockFlashListProps.mock.calls.at(-1)?.[0];
    expect(loadedFlash.keyboardShouldPersistTaps).toBe('handled');
    const loadedFooter = await render(loadedFlash.ListFooterComponent);
    const hub = loadedFooter.getByTestId('catalog-hub');
    const banner = loadedFooter.getByTestId('contribution-footer');
    expect(hub.parent?.children.indexOf(hub)).toBeLessThan(banner.parent?.children.indexOf(banner) ?? -1);
    expect(loadedFooter.queryByTestId('catalog-chips')).toBeNull();
  });

  it('passes the bounded FlashList v2 draw distance without legacy no-op tuning props', async () => {
    await renderWithProviders(
      <RightColumn
        search=""
        setSearch={jest.fn()}
        isRecommendationsVisible={false}
        handleRecommendationsVisibilityChange={jest.fn()}
        activeFiltersCount={0}
        total={travels.length}
        contentPadding={16}
        showInitialLoading={false}
        isError={false}
        showEmptyState={false}
        getEmptyStateMessage={null}
        travels={travels as any}
        gridColumns={3}
        isMobile={false}
        showNextPageLoading={false}
        refetch={jest.fn()}
        renderItem={renderItem as any}
      />
    );

    const props = mockFlashListProps.mock.calls.at(-1)?.[0] as any;
    // Jest рендерит native-ветку, поэтому здесь ожидается native lookahead —
    // он шире одной карточки, чтобы рециклинг не перерисовывал фото при скролле.
    expect(props.drawDistance).toBe(getRightColumnVirtualizationConfig(false, false).drawDistance);
    expect(props.initialNumToRender).toBeUndefined();
    expect(props.maxToRenderPerBatch).toBeUndefined();
    expect(props.windowSize).toBeUndefined();
    expect(props.estimatedItemSize).toBeUndefined();
  });

  it('forces 1 column on mobile regardless of gridColumns prop', async () => {
    await renderWithProviders(
      <RightColumn
        search=""
        setSearch={jest.fn()}
        isRecommendationsVisible={false}
        handleRecommendationsVisibilityChange={jest.fn()}
        activeFiltersCount={0}
        total={travels.length}
        contentPadding={16}
        showInitialLoading={false}
        isError={false}
        showEmptyState={false}
        getEmptyStateMessage={null}
        travels={travels as any}
        gridColumns={3}
        isMobile={true}
        showNextPageLoading={false}
        refetch={jest.fn()}
        renderItem={renderItem as any}
      />
    );

    // Expect one item per row (5 rows)
    for (let i = 0; i < travels.length; i++) {
      expect(screen.getByTestId(`travel-row-${i}`)).toBeTruthy();
      expect(screen.getByTestId(`travel-row-${i}-item-0`)).toBeTruthy();
      expect(screen.queryByTestId(`travel-row-${i}-item-1`)).toBeNull();
    }
  });

  it('splits rows by gridColumns on non-mobile', async () => {
    await renderWithProviders(
      <RightColumn
        search=""
        setSearch={jest.fn()}
        isRecommendationsVisible={false}
        handleRecommendationsVisibilityChange={jest.fn()}
        activeFiltersCount={0}
        total={travels.length}
        contentPadding={16}
        showInitialLoading={false}
        isError={false}
        showEmptyState={false}
        getEmptyStateMessage={null}
        travels={travels as any}
        gridColumns={2}
        isMobile={false}
        showNextPageLoading={false}
        refetch={jest.fn()}
        renderItem={renderItem as any}
      />
    );

    // 5 items with 2 columns => 3 rows
    expect(screen.getByTestId('travel-row-0')).toBeTruthy();
    expect(screen.getByTestId('travel-row-0-item-0')).toBeTruthy();
    expect(screen.getByTestId('travel-row-0-item-1')).toBeTruthy();

    expect(screen.getByTestId('travel-row-1')).toBeTruthy();
    expect(screen.getByTestId('travel-row-1-item-0')).toBeTruthy();
    expect(screen.getByTestId('travel-row-1-item-1')).toBeTruthy();

    expect(screen.getByTestId('travel-row-2')).toBeTruthy();
    expect(screen.getByTestId('travel-row-2-item-0')).toBeTruthy();
    expect(screen.queryByTestId('travel-row-2-item-1')).toBeNull();

    expect(screen.queryByTestId('travel-row-3')).toBeNull();
  });

  it('keeps the mobile results count visible when compact density uses a two-column card grid', async () => {
    await renderWithProviders(
      <RightColumn
        search=""
        setSearch={jest.fn()}
        isRecommendationsVisible={false}
        handleRecommendationsVisibilityChange={jest.fn()}
        activeFiltersCount={0}
        total={travels.length}
        contentPadding={16}
        showInitialLoading={false}
        isError={false}
        showEmptyState={false}
        getEmptyStateMessage={null}
        travels={travels as any}
        gridColumns={2}
        isMobile={false}
        isMobileViewport={true}
        showNextPageLoading={false}
        refetch={jest.fn()}
        renderItem={renderItem as any}
        density="compact"
        onDensityChange={jest.fn()}
        showDensityToggle={true}
      />
    );

    expect(screen.getByTestId('toolbar-results-count')).toBeTruthy();
    expect(screen.getByTestId('travel-row-0-item-0')).toBeTruthy();
    expect(screen.getByTestId('travel-row-0-item-1')).toBeTruthy();
  });

  it('does not announce a misleading zero result count during initial loading', async () => {
    await renderWithProviders(
      <RightColumn
        search=""
        setSearch={jest.fn()}
        isRecommendationsVisible={false}
        handleRecommendationsVisibilityChange={jest.fn()}
        activeFiltersCount={0}
        total={0}
        contentPadding={16}
        showInitialLoading={true}
        isError={false}
        showEmptyState={false}
        getEmptyStateMessage={null}
        travels={[]}
        gridColumns={1}
        isMobile={true}
        isMobileViewport={true}
        showNextPageLoading={false}
        refetch={jest.fn()}
        renderItem={renderItem as any}
        density="comfortable"
        onDensityChange={jest.fn()}
        showDensityToggle={true}
      />
    );

    expect(screen.queryByTestId('toolbar-results-count')).toBeNull();
  });

  it('scrolls to recommendations after toggling them on', async () => {
    const listRef = {
      current: {
        scrollToOffset: jest.fn(),
      },
    } as any;

    const StatefulWrapper = () => {
      const [visible, setVisible] = React.useState(false);

      return (
        <RightColumn
          search=""
          setSearch={jest.fn()}
          isRecommendationsVisible={visible}
          handleRecommendationsVisibilityChange={setVisible}
          activeFiltersCount={0}
          total={travels.length}
          contentPadding={16}
          showInitialLoading={false}
          isError={false}
          showEmptyState={false}
          getEmptyStateMessage={null}
          travels={travels as any}
          gridColumns={1}
          isMobile={true}
          showNextPageLoading={false}
          refetch={jest.fn()}
          renderItem={renderItem as any}
          listRef={listRef}
        />
      );
    };

    await renderWithProviders(<StatefulWrapper />);

    await fireEvent.press(screen.getByTestId('sticky-search-bar-mock'));

    const header = await screen.findByTestId('recommendations-list-header');
    await fireEvent(header, 'layout', { nativeEvent: { layout: { y: 184, height: 376, width: 320 } } });

    await waitFor(() => {
      expect(listRef.current.scrollToOffset).toHaveBeenCalledWith({
        offset: 176,
        animated: true,
      });
    });
  });

  it('rerenders when renderItem changes while travels length stays the same', async () => {
    const { rerender } = await renderWithProviders(
      <RightColumn
        search=""
        setSearch={jest.fn()}
        isRecommendationsVisible={false}
        handleRecommendationsVisibilityChange={jest.fn()}
        activeFiltersCount={0}
        total={travels.length}
        contentPadding={16}
        showInitialLoading={false}
        isError={false}
        showEmptyState={false}
        getEmptyStateMessage={null}
        travels={travels as any}
        gridColumns={2}
        isMobile={false}
        showNextPageLoading={false}
        refetch={jest.fn()}
        renderItem={(t: any) => {
          const React = require('react');
          const { Text } = require('react-native');
          return React.createElement(Text, { testID: `travel-card-${String(t.id)}` }, `off-${t.id}`);
        }}
      />
    );

    expect(screen.getByText('off-1')).toBeTruthy();

    await rerender(
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: {
              queries: { retry: false },
              mutations: { retry: false },
            },
          })
        }
      >
        <ThemeProvider>
          <RightColumn
            search=""
            setSearch={jest.fn()}
            isRecommendationsVisible={false}
            handleRecommendationsVisibilityChange={jest.fn()}
            activeFiltersCount={0}
            total={travels.length}
            contentPadding={16}
            showInitialLoading={false}
            isError={false}
            showEmptyState={false}
            getEmptyStateMessage={null}
            travels={travels as any}
            gridColumns={2}
            isMobile={false}
            showNextPageLoading={false}
            refetch={jest.fn()}
            renderItem={(t: any) => {
              const React = require('react');
              const { Text } = require('react-native');
              return React.createElement(Text, { testID: `travel-card-${String(t.id)}` }, `on-${t.id}`);
            }}
          />
        </ThemeProvider>
      </QueryClientProvider>
    );

    expect(screen.getByText('on-1')).toBeTruthy();
  });

  it('keeps the visible results subtree stable when only search text changes', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    const renderItem = jest.fn((t: any) => {
      const React = require('react');
      const { Text } = require('react-native');
      return React.createElement(Text, { testID: `travel-card-${String(t.id)}` }, t.name);
    });

    const baseProps = {
      setSearch: jest.fn(),
      isRecommendationsVisible: false,
      handleRecommendationsVisibilityChange: jest.fn(),
      activeFiltersCount: 0,
      total: travels.length,
      contentPadding: 16,
      showInitialLoading: false,
      isError: false,
      showEmptyState: false,
      getEmptyStateMessage: null,
      travels: travels as any,
      gridColumns: 2,
      isMobile: false,
      showNextPageLoading: false,
      refetch: jest.fn(),
      renderItem: renderItem as any,
    };

    const { rerender } = await render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <RightColumn
            {...baseProps}
            search=""
          />
        </ThemeProvider>
      </QueryClientProvider>
    );

    const initialRenderCalls = renderItem.mock.calls.length;
    expect(initialRenderCalls).toBeGreaterThan(0);

    await rerender(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <RightColumn
            {...baseProps}
            search="минск"
          />
        </ThemeProvider>
      </QueryClientProvider>
    );

    expect(renderItem.mock.calls).toHaveLength(initialRenderCalls);
  });
});
