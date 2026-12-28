import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { ThemeProvider } from '@/hooks/useTheme';
import StickySearchBar from '@/components/mainPage/StickySearchBar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchHistoryStore } from '@/stores/searchHistoryStore';

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () =>
    (global as any).__mockResponsive ?? {
      width: 1024,
      height: 768,
      isSmallPhone: false,
      isPhone: false,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: true,
      isMobile: false,
      isPortrait: false,
      isLandscape: true,
      orientation: 'landscape',
      breakpoints: {},
      isAtLeast: () => true,
      isAtMost: () => false,
      isBetween: () => false,
    },
}));

const renderWithProviders = async (component: React.ReactElement) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return await render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        {component}
      </ThemeProvider>
    </QueryClientProvider>
  );
};

describe('StickySearchBar Component', () => {
  const mockOnSearchChange = jest.fn();
  const mockOnFiltersPress = jest.fn();
  const mockOnToggleRecommendations = jest.fn();
  const mockOnClearAll = jest.fn();
  const originalPlatformOS = Platform.OS;
  const originalPlatformSelect = Platform.select;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalPlatformOS, configurable: true });
    Platform.select = originalPlatformSelect;
    useSearchHistoryStore.setState({ history: [], _loaded: true });
    (global as any).__mockResponsive = {
      width: 1024,
      height: 768,
      isSmallPhone: false,
      isPhone: false,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: true,
      isMobile: false,
      isPortrait: false,
      isLandscape: true,
      orientation: 'landscape',
      breakpoints: {},
      isAtLeast: () => true,
      isAtMost: () => false,
      isBetween: () => false,
    };
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalPlatformOS, configurable: true });
    Platform.select = originalPlatformSelect;
  });

  it('keeps the filter and clear targets reachable at 320 dp (#4455)', async () => {
    (global as any).__mockResponsive = { width: 320, isSmallPhone: true, isPhone: false, isLargePhone: false };
    await renderWithProviders(
      <StickySearchBar search="Краков" onSearchChange={mockOnSearchChange} onFiltersPress={mockOnFiltersPress}
        isRecommendationsVisible={false} hasActiveFilters={false} />
    );
    const size = Platform.OS === 'android' ? 48 : 44;
    const clear = screen.getByLabelText('Очистить поиск');
    expect(clear).toHaveStyle({ width: size, height: size });
    expect(clear.parent).toHaveStyle({ height: size, paddingVertical: 0 });
    expect(screen.getByTestId('filters-button')).toHaveStyle({ width: size, height: size });
    await fireEvent.press(clear);
    expect(mockOnSearchChange).toHaveBeenCalledWith('');
  });

  it('renders search input and desktop actions', async () => {
    (global as any).__mockResponsive.width = 1536;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    await renderWithProviders(
      <StickySearchBar
        search=""
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        isRecommendationsVisible={false}
        hasActiveFilters={false}
        resultsCount={10}
        activeFiltersCount={0}
        onClearAll={mockOnClearAll}
      />
    );

    expect(screen.getByPlaceholderText('Найти маршрут…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Подборки', expanded: false }).props['aria-expanded']).toBe(false);
    expect(screen.getByText('Подборки')).toBeTruthy();
    const results = screen.getByTestId('results-count-text');
    expect(String((results.props as any).children)).toContain('10');
  });

  it('calls onSearchChange when text is entered', async () => {
    await renderWithProviders(
      <StickySearchBar
        search=""
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        isRecommendationsVisible={false}
        hasActiveFilters={false}
        resultsCount={10}
        activeFiltersCount={0}
        onClearAll={mockOnClearAll}
      />
    );

    const searchInput = screen.getByPlaceholderText('Найти маршрут…');
    await fireEvent.changeText(searchInput, 'test search');

    await waitFor(() => {
      expect(mockOnSearchChange).toHaveBeenCalledWith('test search');
    });
  });

  it('calls onFiltersPress when filters button is pressed (mobile)', async () => {
    (global as any).__mockResponsive = {
      width: 375,
      height: 768,
      isSmallPhone: false,
      isPhone: true,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
      isLandscape: false,
      orientation: 'portrait',
      breakpoints: {},
      isAtLeast: () => false,
      isAtMost: () => true,
      isBetween: () => false,
    };
    await renderWithProviders(
      <StickySearchBar
        search=""
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        isRecommendationsVisible={false}
        hasActiveFilters={false}
        resultsCount={10}
        activeFiltersCount={0}
        onClearAll={mockOnClearAll}
      />
    );

    const filtersButton = screen.getByTestId('filters-button');
    await fireEvent.press(filtersButton);

    expect(mockOnFiltersPress).toHaveBeenCalled();
  });

  it('renders primary mobile action and calls it without using an overlay FAB', async () => {
    (global as any).__mockResponsive = {
      width: 375,
      height: 768,
      isSmallPhone: false,
      isPhone: true,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
      isLandscape: false,
      orientation: 'portrait',
      breakpoints: {},
      isAtLeast: () => false,
      isAtMost: () => true,
      isBetween: () => false,
    };
    const onCreateTravel = jest.fn();

    await renderWithProviders(
      <StickySearchBar
        search=""
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        isRecommendationsVisible={false}
        hasActiveFilters={false}
        resultsCount={10}
        activeFiltersCount={0}
        onClearAll={mockOnClearAll}
        primaryAction={{
          iconName: 'plus',
          label: 'Создать маршрут',
          onPress: onCreateTravel,
          testID: 'create-travel-toolbar-button',
        }}
      />
    );

    const createButton = screen.getByTestId('create-travel-toolbar-button');
    await fireEvent.press(createButton);

    expect(onCreateTravel).toHaveBeenCalledTimes(1);
  });

  it('calls onToggleRecommendations when recommendations button is pressed', async () => {
    await renderWithProviders(
      <StickySearchBar
        search=""
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        isRecommendationsVisible={false}
        hasActiveFilters={false}
        resultsCount={10}
        activeFiltersCount={0}
        onClearAll={mockOnClearAll}
      />
    );

    const recommendationsButton = screen.getByTestId('toggle-recommendations-button');
    await fireEvent.press(recommendationsButton);

    expect(mockOnToggleRecommendations).toHaveBeenCalled();
  });

  it('shows active filters indicator on mobile when hasActiveFilters is true', async () => {
    (global as any).__mockResponsive = {
      width: 375,
      height: 768,
      isSmallPhone: false,
      isPhone: true,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
      isLandscape: false,
      orientation: 'portrait',
      breakpoints: {},
      isAtLeast: () => false,
      isAtMost: () => true,
      isBetween: () => false,
    };
    await renderWithProviders(
      <StickySearchBar
        search=""
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        isRecommendationsVisible={false}
        hasActiveFilters={true}
        resultsCount={10}
        activeFiltersCount={2}
        onClearAll={mockOnClearAll}
      />
    );

    expect(screen.getByTestId('filters-badge')).toBeTruthy();
    expect(screen.queryByText('2 условия')).toBeNull();
  });

  it('calls onClearAll when clear button is pressed', async () => {
    await renderWithProviders(
      <StickySearchBar
        search="test"
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        isRecommendationsVisible={false}
        hasActiveFilters={true}
        resultsCount={10}
        activeFiltersCount={1}
        onClearAll={mockOnClearAll}
      />
    );

    const clearButton = screen.getByTestId('clear-all-button');
    await fireEvent.press(clearButton);

    expect(mockOnClearAll).toHaveBeenCalled();
  });

  it('announces collections as expanded when opened on web', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    await renderWithProviders(
      <StickySearchBar
        search=""
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        isRecommendationsVisible={true}
        hasActiveFilters={false}
        resultsCount={10}
        activeFiltersCount={0}
        onClearAll={mockOnClearAll}
      />
    );

    expect(screen.getByRole('button', { name: 'Подборки', expanded: true })).toBeTruthy();
  });

  it('displays results count correctly on desktop', async () => {
    await renderWithProviders(
      <StickySearchBar
        search=""
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        isRecommendationsVisible={false}
        hasActiveFilters={false}
        resultsCount={25}
        activeFiltersCount={0}
        onClearAll={mockOnClearAll}
      />
    );

    const results = screen.getByTestId('results-count-text');
    expect(String((results.props as any).children)).toContain('25');
  });

  it('shows a pending search status while search is in progress', async () => {
    await renderWithProviders(
      <StickySearchBar
        search="брест"
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        isRecommendationsVisible={false}
        hasActiveFilters={false}
        isSearchPending={true}
        resultsCount={25}
        activeFiltersCount={0}
        onClearAll={mockOnClearAll}
      />
    );

    expect(screen.getByTestId('search-pending-indicator')).toBeTruthy();
    expect(screen.getByTestId('search-pending-status')).toBeTruthy();
    expect(screen.queryByTestId('results-count-text')).toBeNull();
  });

  it('keeps the fixed-width results pill out of the compact row while searching', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    await renderWithProviders(
      <StickySearchBar
        search="брест"
        onSearchChange={mockOnSearchChange}
        onFiltersPress={mockOnFiltersPress}
        onToggleRecommendations={mockOnToggleRecommendations}
        hasActiveFilters={false}
        isSearchPending
        compactMode
        resultsCount={25}
      />,
    );

    expect(screen.getByTestId('search-pending-indicator')).toBeTruthy();
    expect(screen.queryByTestId('results-count-wrapper')).toBeNull();
    expect(screen.getByRole('button', { name: 'Подборки' })).toBeTruthy();
  });

  it.each([false, true])('uses the compact summary row for the count or pending (%s)', async (pending) => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    await renderWithProviders(
      <StickySearchBar
        search="брест"
        onSearchChange={mockOnSearchChange}
        hasActiveFilters={false}
        compactMode
        compactResultsBelow
        isSearchPending={pending}
        resultsCount={25}
      />,
    );

    expect(screen.queryByTestId('results-count-wrapper')).toBeNull();
    if (pending) {
      expect(screen.queryByTestId('toolbar-results-count')).toBeNull();
      expect(screen.getByText('Ищем...')).toBeTruthy();
    } else {
      expect(screen.getByTestId('toolbar-results-count')).toHaveTextContent('25 маршрутов');
    }
  });

  it('renders quick filters and triggers onQuickFilterPress', async () => {
    const mockOnQuickFilterPress = jest.fn();

    await renderWithProviders(
      <StickySearchBar
        search=""
        onSearchChange={mockOnSearchChange}
        hasActiveFilters={false}
        quickFilters={[
          { id: 'popular', label: 'Популярное', active: false },
          { id: 'weekend', label: 'На выходные', active: true },
        ]}
        onQuickFilterPress={mockOnQuickFilterPress}
      />
    );

    await fireEvent.press(screen.getByTestId('quick-filter-popular'));

    expect(screen.getByTestId('quick-filter-weekend').props.accessibilityState?.selected).toBe(true);
    expect(mockOnQuickFilterPress).toHaveBeenCalledWith('popular');
  });

  it('applies a recent query on web mouse down before the input blur hides history', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    Platform.select = (obj: Record<string, unknown>) => obj.web ?? obj.default;
    useSearchHistoryStore.setState({ history: ['гомель', 'краков'], _loaded: true });

    await renderWithProviders(
      <StickySearchBar
        search=""
        onSearchChange={mockOnSearchChange}
        hasActiveFilters={false}
        resultsCount={10}
        activeFiltersCount={0}
      />
    );

    await fireEvent(screen.getByPlaceholderText('Найти маршрут…'), 'focus');

    expect(screen.getByTestId('search-history-panel')).toBeTruthy();

    const historyItem = screen.getByTestId('search-history-item-гомель');
    const preventDefault = jest.fn();
    historyItem.props.onMouseDown({ preventDefault });

    await waitFor(() => {
      expect(preventDefault).toHaveBeenCalled();
      expect(mockOnSearchChange).toHaveBeenCalledWith('гомель');
    });
  });
});
