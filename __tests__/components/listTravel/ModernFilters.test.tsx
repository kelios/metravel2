import CatalogFilterGroupOptions from '@/components/listTravel/filters/CatalogFilterGroupOptions';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import { ThemeProvider } from '@/hooks/useTheme';
import ModernFilters from '@/components/listTravel/ModernFilters';
import { buildFacetCounts, buildTravelFilterGroups } from '@/components/listTravel/utils/filterGroups';
import type { FilterState } from '@/components/listTravel/ModernFilters';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SUPPORTED_LOCALES } from '@/i18n/config';
import { contentLocaleLabel } from '@/utils/contentLocaleFilter';

let mockResponsiveWidth = 0;
jest.mock('@/hooks/useResponsive', () => ({
  ...jest.requireActual('@/hooks/useResponsive'),
  useResponsiveWidth: () => mockResponsiveWidth,
}));

// Mock hooks and contexts
jest.mock('@/hooks/useDebouncedValue', () => ({
  useDebouncedValue: (value: any) => value,
}));

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    userId: 'test-user',
    isSuperuser: false,
  }),
}));

const mockFilterGroups = [
  {
    key: 'categories',
    title: 'Категории',
    options: [
      { id: '1', name: 'Горы', count: 5 },
      { id: '2', name: 'Море', count: 3 },
    ],
    multiSelect: true,
    icon: 'tag',
  },
  {
    key: 'transports',
    title: 'Транспорт',
    options: [
      { id: '1', name: 'Самолет', count: 2 },
      { id: '2', name: 'Поезд', count: 4 },
    ],
    multiSelect: true,
    icon: 'truck',
  },
];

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

describe('ModernFilters Component', () => {
  const mockOnFilterChange = jest.fn();
  const mockOnClearAll = jest.fn();
  const mockOnResetGroup = jest.fn();
  const mockOnYearChange = jest.fn();
  const mockOnToggleModeration = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockResponsiveWidth = 0;
  });

  describe('desktop first frame (#2765)', () => {
    const originalOS = Platform.OS;
    beforeEach(() => { Platform.OS = 'web'; });
    afterEach(() => { Platform.OS = originalOS; });

    const createFrame = () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      return (props: Partial<React.ComponentProps<typeof ModernFilters>> = {}) => (
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <ModernFilters
              initialViewportWidth={1440}
              filterGroups={mockFilterGroups}
              selectedFilters={{}}
              onFilterChange={mockOnFilterChange}
              onResetGroup={mockOnResetGroup}
              onClearAll={mockOnClearAll}
              renderGroupOptions={(slot) => (
                <CatalogFilterGroupOptions
                  {...slot}
                  isLoading={Boolean(props.isLoading)}
                />
              )}
              {...props}
            />
          </ThemeProvider>
        </QueryClientProvider>
      );
    };

    it('opens desktop groups with cached options before its own width is available', async () => {
      await render(createFrame()());
      expect(screen.getByRole('button', { name: 'Свернуть Категории' }).props.accessibilityState.expanded).toBe(true);
      expect(screen.getByRole('checkbox', { name: 'Горы' })).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Самолет' })).toBeTruthy();
      expect(screen.queryByTestId('filters-apply-footer')).toBeNull();
    });

    // #4304: места групп, которым нужен ответ, стоят выше «Категорий» и не забирают у них раскрытие.
    it('opens the categories, not the answer-only groups above them, while facets are pending', async () => {
      await render(createFrame()({
        isLoading: true,
        filterGroups: buildTravelFilterGroups({
          facetCountsPending: true, searchableCountries: true,
          showContentLocaleFilter: true, showDurationRangeFilter: true, showVerifiedTrackFilter: true,
        }),
      }));
      expect(screen.getByTestId('filter-options-loading-categories', { includeHiddenElements: true })).toBeTruthy();
      expect(screen.queryByTestId('filter-options-loading-content_locale', { includeHiddenElements: true })).toBeNull();
      expect(screen.getByRole('button', { name: /^Развернуть Прикреплённый трек/ })).toBeTruthy();
    });

    it('keeps the long country group collapsed and searches only the visible options (#3998)', async () => {
      await render(createFrame()({
        filterGroups: [{
          key: 'countries', title: 'Страны', searchable: true,
          options: [{ id: '1', name: 'Польша' }, { id: '2', name: 'Włochy' }],
        }, ...mockFilterGroups],
        selectedFilters: { countries: ['1'] },
      }));

      expect(screen.queryByTestId('filter-country-search')).toBeNull();
      expect(screen.getByRole('checkbox', { name: 'Горы' })).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Развернуть Страны' }));

      const search = screen.getByTestId('filter-country-search');
      await fireEvent.changeText(search, '  WLO  ');
      expect(screen.getByRole('checkbox', { name: 'Włochy' })).toBeTruthy();
      expect(screen.queryByRole('checkbox', { name: 'Польша' })).toBeNull();
      expect(mockOnFilterChange).not.toHaveBeenCalled();

      await fireEvent.changeText(search, 'Несуществующая страна');
      expect(screen.getByText('Подходящих стран нет')).toBeTruthy();
      await fireEvent.changeText(search, '');
      expect(screen.getByRole('checkbox', { name: 'Польша' }).props.accessibilityState.checked).toBe(true);
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Włochy' }));
      expect(mockOnFilterChange).toHaveBeenCalledWith('countries', '2');
      await fireEvent.changeText(search, 'WLO');
      await fireEvent.press(screen.getByRole('button', { name: 'Свернуть Страны' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Развернуть Страны' }));
      expect(screen.getByTestId('filter-country-search').props.value).toBe('');
      await fireEvent.changeText(screen.getByTestId('filter-country-search'), 'WLO');
      await fireEvent.press(screen.getByRole('button', { name: 'Очистить поиск' }));
      expect(screen.getByTestId('filter-country-search').props.value).toBe('');
      await fireEvent.press(screen.getByTestId('toggle-all-groups'));
      expect(screen.getByTestId('filter-country-search')).toBeTruthy();
      await fireEvent.changeText(screen.getByTestId('filter-country-search'), 'WLO');
      await fireEvent.press(screen.getByTestId('toggle-all-groups'));
      expect(screen.queryByTestId('filter-country-search')).toBeNull();
      await fireEvent.press(screen.getByTestId('toggle-all-groups'));
      expect(screen.getByTestId('filter-country-search').props.value).toBe('');
      expect(screen.getByRole('checkbox', { name: 'Польша' })).toBeTruthy();
    });

    it('never exposes an unresolved country ID; shows a distinct confirmed empty group', async () => {
      const frame = createFrame();
      const props = {
        filterGroups: [{ key: 'countries', title: 'Страны', searchable: true, options: [] }],
        selectedFilters: { countries: ['987654321'] },
      };
      const { rerender } = await render(frame({ ...props, isLoading: true }));
      await fireEvent.press(screen.getByRole('button', { name: 'Развернуть Страны' }));
      expect(screen.queryByText('987654321')).toBeNull();
      expect(screen.queryByText('Подходящих стран нет')).toBeNull();
      await rerender(frame({ ...props, isLoading: false }));
      expect(screen.queryByText('987654321')).toBeNull();
      expect(screen.getByText('Подходящих стран нет')).toBeTruthy();
    });

    it('keeps long web option text wrapped beside its own count and 44px control', async () => {
      const select = jest.spyOn(Platform, 'select').mockImplementation(options => options.web ?? options.default);
      const label = 'Археологическая достопримечательность';
      try {
        await render(createFrame()({
          filterGroups: [{
            ...mockFilterGroups[0],
            options: [{ id: '39', name: label, count: 163 }],
          }],
        }));

        const row = screen.getByRole('checkbox', { name: label });
        expect(StyleSheet.flatten(row.props.style).minHeight).toBe(44);
        const text = screen.getByText(label);
        expect(text.props.numberOfLines).toBeUndefined();
        expect(StyleSheet.flatten(text.props.style)).toMatchObject({ minWidth: 0, overflowWrap: 'anywhere' });
        expect(StyleSheet.flatten(screen.getByText('163', { includeHiddenElements: true }).props.style)).toMatchObject({ flexShrink: 0 });
        await fireEvent.press(row);
        expect(mockOnFilterChange).toHaveBeenCalledWith('categories', '39');
      } finally {
        select.mockRestore();
      }
    });

    it('replaces reserved rows with options and preserves a manually collapsed group', async () => {
      const frame = createFrame();
      const pendingGroups = mockFilterGroups.map(group => ({ ...group, options: [] }));
      const { rerender } = await render(frame({ filterGroups: pendingGroups, isLoading: true }));
      expect(screen.getByTestId('filter-options-loading-categories', { includeHiddenElements: true })).toBeTruthy();
      expect(screen.queryByText('Транспорт')).toBeNull();
      expect(screen.queryByTestId('filter-options-loading-transports', { includeHiddenElements: true })).toBeNull();
      expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
      await fireEvent.press(screen.getByRole('button', { name: 'Свернуть Категории' }));
      expect(screen.getByTestId('filter-options-loading-transports', { includeHiddenElements: true })).toBeTruthy();

      await rerender(frame({ isLoading: false }));
      expect(screen.queryByTestId('filter-options-loading-categories', { includeHiddenElements: true })).toBeNull();
      expect(screen.queryByTestId('filter-options-loading-transports', { includeHiddenElements: true })).toBeNull();
      expect(screen.queryByRole('checkbox', { name: 'Горы' })).toBeNull();
      expect(screen.getByRole('checkbox', { name: 'Самолет' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Развернуть Категории' }).props.accessibilityState.expanded).toBe(false);
    });

    it('keeps cached options and subsequent headers while dictionaries refresh', async () => {
      await render(createFrame()({ isLoading: true }));
      expect(screen.getByRole('checkbox', { name: 'Горы' })).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Самолет' })).toBeTruthy();
      expect(screen.getByText('Транспорт')).toBeTruthy();
      expect(screen.queryByTestId('filter-options-loading-categories', { includeHiddenElements: true })).toBeNull();
    });

    it.each([
      ['web', 1280],
      ['android', 1440],
      ['ios', 1440],
    ] as const)('keeps %s width %s groups collapsed', async (os, width) => {
      Platform.OS = os;
      await render(createFrame()({
        initialViewportWidth: width,
        isLoading: true,
        filterGroups: mockFilterGroups.map(group => ({ ...group, options: [] })),
      }));
      expect(screen.getByRole('button', { name: 'Развернуть Категории' }).props.accessibilityState.expanded).toBe(false);
      expect(screen.getByRole('button', { name: 'Развернуть Транспорт' })).toBeTruthy();
      expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
      expect(screen.getByTestId('filters-apply-footer')).toBeTruthy();
    });

    it('uses live width instead of the inherited desktop width after resize', async () => {
      const frame = createFrame();
      const { rerender } = await render(frame());
      expect(screen.queryByTestId('filters-apply-footer')).toBeNull();
      mockResponsiveWidth = 1280;
      await rerender(frame({ resultsCount: 10 }));
      expect(screen.getByTestId('filters-apply-footer')).toBeTruthy();
    });
  });

  it('renders filter groups correctly', async () => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{}}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
      />
    );

    expect(screen.getByText('Категории')).toBeTruthy();
    expect(screen.getByText('Транспорт')).toBeTruthy();
    expect(screen.getByText('10 маршрутов')).toBeTruthy();
  });

  it.each(['web', 'ios', 'android'] as const)('shows positive locale choices and permits clearing selected zero on %s (#5452)', async platform => {
    const originalOS = Platform.OS;
    Platform.OS = platform;
    const selectedFilters = { content_locale: ['uk'] as ('uk')[] };
    try {
      await renderWithProviders(
        <ModernFilters
          filterGroups={buildTravelFilterGroups({
            showContentLocaleFilter: true, facetCountsCurrent: true, selectedFilters,
            facetCounts: buildFacetCounts({ content_locale: SUPPORTED_LOCALES.map(id => ({ id, count: id === 'ru' ? 455 : 0 })) }),
          })}
          selectedFilters={selectedFilters}
          onFilterChange={mockOnFilterChange}
          onResetGroup={mockOnResetGroup}
          onClearAll={mockOnClearAll}
        />
      );
      await fireEvent.press(screen.getByText('Язык материала'));
      expect(screen.getByRole('checkbox', { name: contentLocaleLabel('ru')! })).toBeTruthy();
      const selectedZero = screen.getByRole('checkbox', { name: contentLocaleLabel('uk')! });
      expect(selectedZero.props.accessibilityState.checked).toBe(true);
      for (const id of ['be', 'en', 'pl'] as const) {
        expect(screen.queryByRole('checkbox', { name: contentLocaleLabel(id)! })).toBeNull();
      }
      await fireEvent.press(selectedZero);
      expect(mockOnFilterChange).toHaveBeenLastCalledWith('content_locale', 'uk');
    } finally { Platform.OS = originalOS; }
  });

  it('calls onFilterChange when filter option is selected', async () => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{}}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
      />
    );

    await fireEvent.press(screen.getByText('Категории'));
    const categoryButton = screen.getByText('Горы');
    await fireEvent.press(categoryButton);

    await waitFor(() => {
      expect(mockOnFilterChange).toHaveBeenCalledWith('categories', '1');
    });
  });

  it('shows correct pluralization for results count', async () => {
    const { rerender } = await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{}}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={1}
      />
    );

    expect(screen.getByText('1 маршрут')).toBeTruthy();

    await rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>
          <ModernFilters
            filterGroups={mockFilterGroups}
            selectedFilters={{}}
            onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
            onClearAll={mockOnClearAll}
            resultsCount={5}
          />
        </ThemeProvider>
      </QueryClientProvider>
    );

    expect(screen.getByText('5 маршрутов')).toBeTruthy();
  });

  // #2375: группы, совпадающие с выбором по умолчанию экрана, не считаются активными
  it('does not count groups equal to defaultSelectedFilters as active', async () => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{ categories: ['1', '2'] }}
        defaultSelectedFilters={{ categories: [2, 1] }}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
      />
    );

    expect(screen.queryByRole('button', { name: /Очистить все фильтры/ })).toBeNull();
  });

  it('counts a group that deviates from defaultSelectedFilters', async () => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{ categories: ['1'] }}
        defaultSelectedFilters={{ categories: ['1', '2'] }}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
      />
    );

    expect(screen.getByRole('button', { name: 'Очистить все фильтры (1)' })).toBeTruthy();
  });

  it.each([
    ['2026', undefined, 1],
    [2026, undefined, 1],
    ['abc', undefined, 1],
    [undefined, undefined, 0],
    ['', undefined, 0],
    ['  ', undefined, 0],
    [' 2026 ', 2026, 0],
    [2025, '2026', 1],
    [undefined, '2026', 1],
  ] as const)('counts year %p against default %p as %p', async (year, defaultYear, count) => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{ year } as FilterState}
        defaultSelectedFilters={{ year: defaultYear }}
        year={year}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
      />,
    );

    const reset = screen.queryByRole('button', { name: /Очистить все фильтры/ });
    if (count === 0) {
      expect(reset).toBeNull();
    } else {
      expect(reset).toBeTruthy();
      await fireEvent.press(reset!);
      expect(mockOnClearAll).toHaveBeenCalledTimes(1);
    }
  });

  it('keeps selected badges but hides group clear for reordered duplicate defaults', async () => {
    await renderWithProviders(<ModernFilters filterGroups={mockFilterGroups}
      selectedFilters={{ categories: ['2', '1', '1'] }}
      defaultSelectedFilters={{ categories: ['1', '2', '2'] }}
      onFilterChange={mockOnFilterChange} onResetGroup={mockOnResetGroup} onClearAll={mockOnClearAll} />);
    expect(screen.queryByRole('button', { name: /Очистить.*выбранных/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Очистить все фильтры/ })).toBeNull();
    expect(screen.getByText('3', { includeHiddenElements: true })).toBeTruthy();
  });

  it('restores changed defaults once without toggling or clearing other groups', async () => {
    await renderWithProviders(<ModernFilters filterGroups={mockFilterGroups}
      selectedFilters={{ categories: ['2'], transports: ['1'] }}
      defaultSelectedFilters={{ categories: ['1', '2'] }}
      onFilterChange={mockOnFilterChange} onResetGroup={mockOnResetGroup} onClearAll={mockOnClearAll} />);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Очистить 1 выбранных' })[0]);
    expect(mockOnResetGroup).toHaveBeenCalledTimes(1);
    expect(mockOnResetGroup).toHaveBeenCalledWith('categories', ['1', '2']);
    expect(mockOnFilterChange).not.toHaveBeenCalled();
    expect(mockOnClearAll).not.toHaveBeenCalled();
  });

  it('offers reset when all defaults were removed, and clears ordinary groups to empty', async () => {
    await renderWithProviders(<ModernFilters filterGroups={mockFilterGroups}
      selectedFilters={{ categories: [], transports: ['1'] }}
      defaultSelectedFilters={{ categories: ['1', '2'] }}
      onFilterChange={mockOnFilterChange} onResetGroup={mockOnResetGroup} onClearAll={mockOnClearAll} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Очистить 2 выбранных' }));
    expect(mockOnResetGroup).toHaveBeenCalledWith('categories', ['1', '2']);
    await fireEvent.press(screen.getByRole('button', { name: 'Очистить 1 выбранных' }));
    expect(mockOnResetGroup).toHaveBeenCalledWith('transports', []);
  });

  it('calls onClearAll when clear button is pressed', async () => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{ categories: ['1'] }}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
      />
    );

    const clearButton = screen.getByRole('button', { name: 'Очистить все фильтры (1)' });
    await fireEvent.press(clearButton);

    expect(mockOnClearAll).toHaveBeenCalled();
  });

  it('displays year filter when provided', async () => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{}}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
        year={2023}
        onYearChange={mockOnYearChange}
      />
    );

    expect(screen.getByDisplayValue('2023')).toBeTruthy();
  });

  // #3723: «202» и «9999» попадали в адрес, чип и выдачу и опустошали фасеты.
  describe('year input applies only a complete allowed year (#3723)', () => {
    const YearHarness = ({ initialYear, onYearChange }: { initialYear?: string; onYearChange: (value?: string) => void }) => {
      const [year, setYear] = React.useState<string | undefined>(initialYear);
      return (
        <ModernFilters
          filterGroups={mockFilterGroups}
          selectedFilters={year ? ({ year } as FilterState) : {}}
          onFilterChange={mockOnFilterChange}
          onResetGroup={mockOnResetGroup}
          onClearAll={mockOnClearAll}
          year={year}
          onYearChange={(value) => {
            onYearChange(value);
            setYear(value);
          }}
        />
      );
    };
    const yearInput = () => screen.getByLabelText('Фильтр по году');

    it('retains an invalid draft on submit and blur without changing the applied query', async () => {
      await renderWithProviders(<YearHarness initialYear="2025" onYearChange={mockOnYearChange} />);

      await fireEvent.changeText(yearInput(), '202');
      expect(yearInput().props.value).toBe('202');
      await fireEvent.changeText(yearInput(), '9999');
      await fireEvent.changeText(yearInput(), '1899');
      expect(mockOnYearChange).not.toHaveBeenCalled();

      await fireEvent(yearInput(), 'submitEditing');
      await fireEvent(yearInput(), 'blur');
      expect(yearInput().props.value).toBe('1899');
      expect(screen.getByText(`Введите год от 1900 до ${new Date().getFullYear() + 1}.`)).toBeTruthy();
      expect(screen.getByText('В выдаче пока применён год 2025.')).toBeTruthy();
      expect(mockOnYearChange).not.toHaveBeenCalled();

      await fireEvent.changeText(yearInput(), '2024');
      expect(mockOnYearChange).toHaveBeenLastCalledWith('2024');
      expect(screen.queryByText('В выдаче пока применён год 2025.')).toBeNull();
    });

    it.each([false, true])('clears an unapplied draft with Clear All (shared revision: %s)', async (sharedRevision) => {
      const ClearHarness = () => {
        const [revision, setRevision] = React.useState(0);
        return (
          <ModernFilters
            filterGroups={mockFilterGroups}
            selectedFilters={revision === 0 ? { categories: ['1'] } : {}}
            onFilterChange={mockOnFilterChange}
            onResetGroup={mockOnResetGroup}
            onClearAll={() => {
              mockOnClearAll();
              setRevision((value) => value + 1);
            }}
            yearResetRevision={sharedRevision ? revision : undefined}
            onYearChange={mockOnYearChange}
          />
        );
      };
      await renderWithProviders(<ClearHarness />);
      await fireEvent.changeText(yearInput(), '202');
      expect(screen.queryByText(/Введите год от/)).toBeNull();
      await fireEvent.changeText(yearInput(), '9999');
      expect(screen.getByText(/Введите год от/)).toBeTruthy();

      await fireEvent.press(screen.getByRole('button', { name: 'Очистить все фильтры (1)' }));
      expect(yearInput().props.value).toBe('');
      expect(screen.queryByText(/Введите год от/)).toBeNull();
      expect(mockOnClearAll).toHaveBeenCalledTimes(1);
      expect(mockOnYearChange).not.toHaveBeenCalled();
    });

    it('applies a full allowed year once and clears the filter when the field is emptied', async () => {
      await renderWithProviders(<YearHarness onYearChange={mockOnYearChange} />);

      await fireEvent.changeText(yearInput(), '2');
      await fireEvent.changeText(yearInput(), '202');
      await fireEvent.changeText(yearInput(), '2024');
      expect(mockOnYearChange).toHaveBeenCalledTimes(1);
      expect(mockOnYearChange).toHaveBeenLastCalledWith('2024');
      expect(yearInput().props.value).toBe('2024');

      await fireEvent.changeText(yearInput(), '');
      expect(mockOnYearChange).toHaveBeenCalledTimes(2);
      expect(mockOnYearChange).toHaveBeenLastCalledWith(undefined);
      expect(yearInput().props.value).toBe('');
    });
  });

  it('does not suggest the current year as if the empty year filter were active', async () => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{}}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
        onYearChange={mockOnYearChange}
      />
    );

    expect(screen.queryByPlaceholderText(String(new Date().getFullYear()))).toBeNull();
    expect(screen.getByPlaceholderText('Любой год')).toBeTruthy();
  });

  it('uses a mobile-safe font size for the year input', async () => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{}}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
        year={2023}
        onYearChange={mockOnYearChange}
      />
    );

    const yearInput = screen.getByDisplayValue('2023');
    const styles = Array.isArray(yearInput.props.style) ? yearInput.props.style : [yearInput.props.style];
    const flattened = Object.assign({}, ...styles.filter(Boolean));

    expect(flattened.fontSize).toBeGreaterThanOrEqual(16);
  });

  it('keeps mobile web filter chrome compact', async () => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{}}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={330}
        year={2026}
        onYearChange={mockOnYearChange}
        onClose={jest.fn()}
      />
    );

    const toggleAll = screen.getByTestId('toggle-all-groups');
    const toggleStyle = StyleSheet.flatten(toggleAll.props.style);
    expect(toggleStyle.height).toBe(44);
    // Icon-only on native — fixed 44×44 accessible target, not the wide text variant (F-39).
    expect(toggleStyle.width).toBe(44);

    expect(screen.getByText('330 маршрутов')).toBeTruthy();
    const resultsChip = screen.getByTestId('filters-results-chip');
    const resultsChipStyle = StyleSheet.flatten(resultsChip.props.style);
    expect(resultsChipStyle.flexShrink).toBe(0);

    const footer = screen.getByTestId('filters-apply-footer');
    const footerStyle = StyleSheet.flatten(footer.props.style);
    expect(footerStyle.paddingTop).toBe(8);
    expect(footerStyle.marginTop).toBe(4);

    const applyButton = screen.getByTestId('filters-apply-button');
    const applyStyle = StyleSheet.flatten(applyButton.props.style);
    expect(applyStyle).toMatchObject({ flexGrow: 1, maxWidth: 240 });
    expect(applyStyle.minHeight).toBeGreaterThanOrEqual(44);

    const yearInput = screen.getByDisplayValue('2026');
    const yearStyle = StyleSheet.flatten(yearInput.props.style);
    // #3918: ширина под плейсхолдер «Любой год» во всех локалях.
    expect(yearStyle.maxWidth).toBe(148);
    expect(yearStyle.minHeight).toBe(38);
  });

  it('renders the expand/collapse toggle icon-only on native (F-39)', async () => {
    const originalOS = Platform.OS;
    Platform.OS = 'android';
    try {
      await renderWithProviders(
        <ModernFilters
          filterGroups={mockFilterGroups}
          selectedFilters={{}}
          onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
          onClearAll={mockOnClearAll}
          resultsCount={385}
          onClose={jest.fn()}
        />
      );

      // Toggle button still present, but icon-only — no «Развернуть/Свернуть» label
      // widening headerRight over the results chip.
      expect(screen.getByTestId('toggle-all-groups')).toBeTruthy();
      expect(screen.queryByText('Развернуть')).toBeNull();
      expect(screen.queryByText('Свернуть')).toBeNull();

      // Chip stays non-shrinking — the F-39 fix frees space via the toggle, not by
      // compressing the chip (contract preserved).
      const resultsChip = screen.getByTestId('filters-results-chip');
      const resultsChipStyle = StyleSheet.flatten(resultsChip.props.style);
      expect(resultsChipStyle.flexShrink).toBe(0);
    } finally {
      Platform.OS = originalOS;
    }
  });

  it('shows moderation toggle for superuser', async () => {
    // Mock superuser
    jest.spyOn(require('@/context/AuthContext'), 'useAuth').mockReturnValue({
      userId: 'test-user',
      isSuperuser: true,
    });

    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{}}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
        showModeration={true}
        moderationValue={0}
        onToggleModeration={mockOnToggleModeration}
      />
    );

    expect(screen.getByText('Только на модерации')).toBeTruthy();
  });

  it('shows drafts filter for author travels', async () => {
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{}}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
        showDraftsOnly={true}
        draftsOnlyValue={true}
        onToggleDraftsOnly={mockOnToggleModeration}
      />
    );

    expect(screen.getByText('Показать черновики')).toBeTruthy();
    expect(screen.getByLabelText('Показать черновики').props.accessibilityState).toEqual({ checked: true });
  });

  it('shows published-only filter for author travels', async () => {
    const onTogglePublishedOnly = jest.fn();

    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{}}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
        showPublishedOnly={true}
        publishedOnlyValue={true}
        onTogglePublishedOnly={onTogglePublishedOnly}
      />
    );

    expect(screen.getByText('Только опубликованные')).toBeTruthy();
    expect(screen.getByLabelText('Только опубликованные').props.accessibilityState).toEqual({ checked: true });

    await fireEvent.press(screen.getByLabelText('Только опубликованные'));
    expect(onTogglePublishedOnly).toHaveBeenCalledTimes(1);
  });

  it('marks status rows with aria-checked on web', async () => {
    // react-native-web 0.21 не форвардит accessibilityState в DOM, поэтому без
    // явного aria-checked строка role="checkbox" читается как «не отмечена».
    const originalOS = Platform.OS;
    Platform.OS = 'web';
    try {
      await renderWithProviders(
        <ModernFilters
          filterGroups={mockFilterGroups}
          selectedFilters={{}}
          onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
          onClearAll={mockOnClearAll}
          resultsCount={10}
          showPublishedOnly={true}
          publishedOnlyValue={true}
          onTogglePublishedOnly={jest.fn()}
          showDraftsOnly={true}
          draftsOnlyValue={false}
          onToggleDraftsOnly={jest.fn()}
          showAllAuthorsUnpublishedOnly={true}
          allAuthorsUnpublishedOnlyValue={true}
          onToggleAllAuthorsUnpublishedOnly={jest.fn()}
        />
      );

      expect(screen.getByTestId('filter-published-only').props['aria-checked']).toBe(true);
      expect(screen.getByTestId('filter-drafts-only').props['aria-checked']).toBe(false);
      expect(screen.getByTestId('filter-all-authors-unpublished-only').props['aria-checked']).toBe(true);
    } finally {
      Platform.OS = originalOS;
    }
  });

  it('shows the all-authors scope and lets the admin reset it as the only active filter', async () => {
    const onToggleAllAuthorsUnpublishedOnly = jest.fn();
    await renderWithProviders(
      <ModernFilters
        filterGroups={mockFilterGroups}
        selectedFilters={{ allAuthorsUnpublishedOnly: true } as unknown as FilterState}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        showAllAuthorsUnpublishedOnly
        allAuthorsUnpublishedOnlyValue
        onToggleAllAuthorsUnpublishedOnly={onToggleAllAuthorsUnpublishedOnly}
      />
    );

    const row = screen.getByRole('checkbox', { name: 'Неопубликованные (на модерации)' });
    expect(row.props.accessibilityState).toEqual({ checked: true });
    expect(row.props.accessibilityHint).toBe('Показывать неопубликованные статьи на модерации');
    await fireEvent.press(row);
    expect(onToggleAllAuthorsUnpublishedOnly).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByRole('button', { name: 'Очистить все фильтры (1)' }));
    expect(mockOnClearAll).toHaveBeenCalledTimes(1);
  });

  it('moves selected object option to top of the group list', async () => {
    const objectGroup = [
      {
        key: 'categoryTravelAddress',
        title: 'ОБЪЕКТЫ',
        options: [
          { id: '1', name: 'Акведук' },
          { id: '2', name: 'Амфитеатр' },
          { id: '84', name: 'Озеро' },
        ],
        multiSelect: true,
        icon: 'map-pin',
      },
    ];

    await renderWithProviders(
      <ModernFilters
        filterGroups={objectGroup as any}
        selectedFilters={{ categoryTravelAddress: [84] as any }}
        onFilterChange={mockOnFilterChange}
        onResetGroup={mockOnResetGroup}
        onClearAll={mockOnClearAll}
        resultsCount={10}
      />
    );

    await fireEvent.press(screen.getByText('ОБЪЕКТЫ'));

    const optionTexts = screen.getAllByText(/Акведук|Амфитеатр|Озеро/);
    expect(optionTexts[0].props.children).toBe('Озеро');
    expect(screen.queryByText('Выбрано:')).toBeNull();
    expect(screen.getAllByText('Озеро').length).toBeGreaterThan(1);
  });
});
