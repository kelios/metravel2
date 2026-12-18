import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

import SidebarFilters from '@/components/listTravel/SidebarFilters';

const modernFiltersProps: Record<string, any>[] = [];

jest.mock('@/components/listTravel/ModernFilters', () => {
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, any>) => {
      modernFiltersProps.push(props);
      return <Text testID="modern-filters">filters</Text>;
    },
  };
});

const baseProps = {
  isMobile: false,
  filterGroups: [],
  total: 0,
  isSuper: false,
  setSearch: jest.fn(),
  resetFilters: jest.fn(),
};

const lastProps = () => modernFiltersProps[modernFiltersProps.length - 1];

describe('SidebarFilters publication-status rows', () => {
  beforeEach(() => {
    modernFiltersProps.length = 0;
  });

  // #2081: RightColumn hides its results counter on a failed travel-list load
  // (`resultsCount={isError ? undefined : total}` — components/listTravel/RightColumn.tsx).
  // The persistent SidebarFilters chip must match, gated on the list's own error
  // (`hasResultsError`) rather than on the unrelated filter-options error (`isError`).
  it('hides the results chip when the travel list failed to load, independent of filter-options isError', async () => {
    await render(
      <SidebarFilters
        {...baseProps}
        filter={{}}
        onSelect={jest.fn()}
        total={0}
        hasResultsError
      />
    );

    expect(lastProps().resultsCount).toBeUndefined();
  });

  it('shows the real results count once the travel list loads successfully', async () => {
    await render(
      <SidebarFilters
        {...baseProps}
        filter={{}}
        onSelect={jest.fn()}
        total={42}
        hasResultsError={false}
      />
    );

    expect(lastProps().resultsCount).toBe(42);
  });

  it('resets a multi-select group atomically without clearing another group', async () => {
    const onSelect = jest.fn();
    await render(<SidebarFilters {...baseProps} filter={{ countries: ['1', '2'], categories: ['hike'] }}
      filterGroups={[{ key: 'countries', title: 'Страны', options: [], multiSelect: true }]}
      onSelect={onSelect} />);
    lastProps().onResetGroup('countries', []);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('countries', []);
  });

  it('resets a single-select group to undefined rather than an array', async () => {
    const onSelect = jest.fn();
    await render(<SidebarFilters {...baseProps} filter={{ sort: 'date' }}
      filterGroups={[{ key: 'sort', title: 'Порядок', options: [], multiSelect: false }]}
      onSelect={onSelect} />);
    lastProps().onResetGroup('sort', []);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('sort', undefined);
  });

  it('hides both status rows outside "Мои путешествия"', async () => {
    await render(<SidebarFilters {...baseProps} filter={{}} onSelect={jest.fn()} />);

    expect(lastProps().showPublishedOnly).toBe(false);
    expect(lastProps().showDraftsOnly).toBe(false);
  });

  it('turns the published-only row on and off through the shared filter key', async () => {
    const onSelect = jest.fn();
    const screen = await render(
      <SidebarFilters {...baseProps} isMeTravel filter={{}} onSelect={onSelect} />
    );

    expect(lastProps().showPublishedOnly).toBe(true);
    expect(lastProps().publishedOnlyValue).toBe(false);

    lastProps().onTogglePublishedOnly();
    expect(onSelect).toHaveBeenCalledWith('publishedOnly', true);

    // Повторное нажатие снимает фильтр, а не переключает его на другое значение:
    // buildTravelQueryParams различает только `true` и отсутствие ключа.
    onSelect.mockClear();
    await await screen.rerender(
      <SidebarFilters
        {...baseProps}
        isMeTravel
        filter={{ publishedOnly: true }}
        onSelect={onSelect}
      />
    );

    expect(lastProps().publishedOnlyValue).toBe(true);
    lastProps().onTogglePublishedOnly();
    expect(onSelect).toHaveBeenCalledWith('publishedOnly', undefined);
  });

  it('keeps the drafts row on its own filter key', async () => {
    const onSelect = jest.fn();
    await render(
      <SidebarFilters
        {...baseProps}
        isMeTravel
        filter={{ draftsOnly: true }}
        onSelect={onSelect}
      />
    );

    expect(lastProps().draftsOnlyValue).toBe(true);
    expect(lastProps().publishedOnlyValue).toBe(false);

    lastProps().onToggleDraftsOnly();
    expect(onSelect).toHaveBeenCalledWith('draftsOnly', undefined);
  });

  it.each([
    { isSuper: false, isMeTravel: false },
    { isSuper: false, isMeTravel: true },
    { isSuper: true, isMeTravel: false },
  ])('hides the all-authors filter without admin access to My travels: %j', async (scope) => {
    await render(<SidebarFilters {...baseProps} {...scope} filter={{}} onSelect={jest.fn()} />);

    expect(lastProps().showAllAuthorsUnpublishedOnly).toBe(false);
  });

  it('lets an admin toggle all-authors unpublished articles from My travels', async () => {
    const onSelect = jest.fn();
    const screen = await render(
      <SidebarFilters {...baseProps} isSuper isMeTravel filter={{}} onSelect={onSelect} />
    );

    expect(lastProps().showAllAuthorsUnpublishedOnly).toBe(true);
    expect(lastProps().allAuthorsUnpublishedOnlyValue).toBe(false);
    lastProps().onToggleAllAuthorsUnpublishedOnly();
    expect(onSelect).toHaveBeenCalledWith('allAuthorsUnpublishedOnly', true);

    onSelect.mockClear();
    await await screen.rerender(
      <SidebarFilters
        {...baseProps}
        isSuper
        isMeTravel
        filter={{ allAuthorsUnpublishedOnly: true }}
        onSelect={onSelect}
      />
    );

    expect(lastProps().allAuthorsUnpublishedOnlyValue).toBe(true);
    lastProps().onToggleAllAuthorsUnpublishedOnly();
    expect(onSelect).toHaveBeenCalledWith('allAuthorsUnpublishedOnly', undefined);
  });
});

describe('web catalog-owned filter controls', () => {
  const originalOS = Platform.OS;
  beforeEach(() => { Platform.OS = 'web'; });
  afterEach(() => { Platform.OS = originalOS; });

  it('hides only settled known-empty unselected facets, then clears only the query', async () => {
    const onSelect = jest.fn();
    const setSearch = jest.fn();
    const resetFilters = jest.fn();
    const base = { ...baseProps, useSharedWebFilters: true, onSelect, setSearch, resetFilters,
      filter: { transports: ['1'] }, settledEmptyFacetKeys: ['month', 'transports'],
      filterGroups: [
        { key: 'month', title: 'Месяц', options: [] },
        { key: 'transports', title: 'Транспорт', options: [] },
        { key: 'over_nights_stay', title: 'Ночлег', options: [] },
      ] };
    const screen = await render(<SidebarFilters {...base} hasResultsLoading />);
    expect(screen.queryByTestId('catalog-empty-facets')).toBeNull();
    expect(lastProps().filterGroups).toHaveLength(3);
    await screen.rerender(<SidebarFilters {...base} />);
    expect(screen.getByTestId('catalog-empty-facets')).toBeTruthy();
    expect(lastProps().filterGroups.map(({ key }: { key: string }) => key)).toEqual(['transports', 'over_nights_stay']);
    await fireEvent.press(screen.getByRole('button', { name: 'Очистить поиск' }));
    expect(setSearch).toHaveBeenCalledWith('');
    expect(resetFilters).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    await screen.rerender(<SidebarFilters {...base} settledEmptyFacetKeys={undefined} />);
    expect(screen.queryByTestId('catalog-empty-facets')).toBeNull();
    expect(lastProps().filterGroups).toHaveLength(3);
  });
});
