import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@/hooks/useTheme';
import ModernFilters from '@/components/listTravel/ModernFilters';
import type { FilterState } from '@/components/listTravel/ModernFilters';

jest.mock('@/hooks/useResponsive', () => ({
  ...jest.requireActual('@/hooks/useResponsive'),
  useResponsiveWidth: () => 0,
}));
jest.mock('@/hooks/useDebouncedValue', () => ({ useDebouncedValue: (value: unknown) => value }));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ userId: 'test-user', isSuperuser: false }),
}));

const groups = [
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
];

async function renderHeader(params: {
  os: string;
  selectedFilters: FilterState;
  embeddedSidebar?: boolean;
  onClose?: () => void;
}) {
  (Platform as { OS: string }).OS = params.os;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ModernFilters
          filterGroups={groups}
          selectedFilters={params.selectedFilters}
          onFilterChange={jest.fn()}
          onResetGroup={jest.fn()}
          onClearAll={jest.fn()}
          resultsCount={27}
          embeddedSidebar={params.embeddedSidebar}
          onClose={params.onClose}
        />
      </ThemeProvider>
    </QueryClientProvider>,
  );
  const flat = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);
  return {
    header: flat('filters-header'),
    left: flat('filters-header-left'),
    right: flat('filters-header-right'),
    chip: flat('filters-results-chip'),
  };
}

// #3538: «Сбросить N» не помещается в один ряд с «Фильтры» и чипом результатов —
// ни на телефоне 360–412 dp (наложение на чип), ни в iPad-сайдбаре ~193–210 pt
// (row flex-wrap там не срабатывал: заголовок сжимался до столбика по букве,
// чип терял число). Контракт: на native с активными фильтрами шапка — две
// детерминированные строки; без фильтров и на web — прежний один ряд.
describe('ModernFilters header layout with active filters (#3538)', () => {
  const originalOS = Platform.OS;
  afterEach(() => {
    (Platform as { OS: string }).OS = originalOS;
  });

  const expectStacked = (s: Awaited<ReturnType<typeof renderHeader>>) => {
    // Две строки: заголовок+чип на всю ширину, действия ниже у правого края.
    expect(s.header.flexDirection).toBe('column');
    expect(s.header.alignItems).toBe('stretch');
    expect(s.header.flexWrap).toBeUndefined();
    // flex: 0 → basis по контенту: строка не схлопывается в колонке и не
    // делит ширину с «Сбросить N» — заголовок не сжимается до букв.
    expect(s.left.flex).toBe(0);
    expect(s.left.width).toBe('100%');
    expect(s.left.flexWrap).toBe('wrap');
    expect(s.right.alignSelf).toBe('flex-end');
    expect(s.right.flexWrap).toBe('wrap');
    expect(s.right.maxWidth).toBe('100%');
    // Чип с числом целиком: не сжимается и не шире строки.
    expect(s.chip.flexShrink).toBe(0);
    expect(s.chip.maxWidth).toBe('100%');
  };

  it.each(['android', 'ios'])('stacks the phone sheet header on %s (360–412 dp)', async (os) => {
    expectStacked(await renderHeader({ os, selectedFilters: { categories: ['1'] }, onClose: jest.fn() }));
  });

  it.each(['ios', 'android'])('stacks the embedded tablet sidebar header on %s (~193–210 pt)', async (os) => {
    const s = await renderHeader({ os, selectedFilters: { categories: ['1', '2'] }, embeddedSidebar: true });
    expectStacked(s);
    // Embedded-вариант не возвращает flex-shrink заголовку в ряд: строка
    // заголовка занимает всю ширину сайдбара.
    expect(s.left.flex).toBe(0);
  });

  it('keeps the single row on native without active filters (no reset pill)', async () => {
    const s = await renderHeader({ os: 'android', selectedFilters: {}, onClose: jest.fn() });
    expect(s.header.flexDirection).toBe('row');
    expect(s.left.flex).toBe(1);
    expect(s.left.width).toBeUndefined();
    expect(s.right.alignSelf).toBeUndefined();
  });

  it('keeps the web header unchanged with active filters', async () => {
    const s = await renderHeader({ os: 'web', selectedFilters: { categories: ['1'] } });
    expect(s.header.flexDirection).toBe('row');
    expect(s.header.flexWrap).toBeUndefined();
    expect(s.left.flex).toBe(1);
    expect(s.left.width).toBeUndefined();
    expect(s.right.alignSelf).toBeUndefined();
    expect(s.right.marginLeft).toBeUndefined();
  });
});
