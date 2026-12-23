import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Platform } from 'react-native';

const mockPush = jest.fn();
const mockCancelOperation = jest.fn();
const mockRetryOperation = jest.fn(() => Promise.resolve());
const mockClearOperation = jest.fn();
const mockUseOfflineCatalog = jest.fn();
const mockPrepareTravelOfflineOpen = jest.fn();
jest.mock('@/components/offline/prepareTravelOfflineOpen', () => ({
  prepareTravelOfflineOpen: () => mockPrepareTravelOfflineOpen(),
}));

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('@expo/vector-icons/Feather', () => {
  const MockFeather = () => null;
  return { __esModule: true, default: MockFeather };
});

jest.mock('@/components/ui/Button', () => {
  const { Pressable, Text } = require('react-native');
  const MockButton = ({ label, accessibilityLabel, onPress, loading, testID }: {
    label: string; accessibilityLabel?: string; onPress: () => void; loading?: boolean; testID?: string;
  }) => (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} disabled={loading}>
      <Text>{label}</Text>
    </Pressable>
  );
  return { __esModule: true, default: MockButton };
});

jest.mock('@/components/ui/Chip', () => {
  const { Pressable, Text } = require('react-native');
  const MockChip = ({ label, onPress }: { label: string; onPress: () => void }) => (
    <Pressable accessibilityRole="button" onPress={onPress}>
      <Text>{label}</Text>
    </Pressable>
  );
  return { __esModule: true, default: MockChip };
});

jest.mock('@/components/ui/EmptyState', () => {
  const { Text } = require('react-native');
  const MockEmptyState = ({ title }: { title: string }) => <Text>{title}</Text>;
  return { __esModule: true, default: MockEmptyState };
});

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ userId: null }),
}));

jest.mock('@/hooks/useOfflineCatalog', () => ({
  useOfflineCatalog: (...args: unknown[]) => mockUseOfflineCatalog(...args),
}));

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    background: '#fff',
    surface: '#fff',
    primaryDark: '#123',
    text: '#111',
    textMuted: '#666',
    border: '#ddd',
    danger: '#c00',
  }),
}));

jest.mock('@/i18n/LocaleProvider', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => (
      key === 'offline:progress'
        ? `${key}:${String(values?.done)}/${String(values?.total)}`
        : key === 'offline:summary'
          ? `${key}:${String(values?.count)}:${String(values?.size)}`
          : key === 'offline:copyPhotosSaved'
            ? `${key}:${String(values?.photos)}`
            : key
    ),
  }),
}));

jest.mock('@/i18n/format', () => ({
  formatDate: () => 'Jul 29',
  formatInteger: (value: number) => String(value),
  formatNumber: (value: number) => String(value),
  selectPlural: (_value: number, options: { other: string }) => options.other,
}));

jest.mock('@/services/offline/mapOfflineAdapter', () => ({
  deleteMapRegionOffline: jest.fn(),
}));

jest.mock('@/utils/confirmAction', () => ({
  confirmAction: jest.fn(() => Promise.resolve(true)),
}));

import OfflineLibraryScreen from '@/app/(tabs)/offline';

const baseCatalogState = {
  items: [],
  summary: { packageCount: 0, bytes: 0 },
  operations: [],
  isLoading: false,
  remove: jest.fn(),
  setPinned: jest.fn(),
  cancelOperation: mockCancelOperation,
  retryOperation: mockRetryOperation,
  clearOperation: mockClearOperation,
};

describe('OfflineLibraryScreen operation states', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseOfflineCatalog.mockReturnValue(baseCatalogState);
  });

  it('reports the active category and restores the total without counting operations twice', async () => {
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [
        { key: 'article:10', sourceId: '10', type: 'article', route: '/articles/saved', title: 'Saved article', status: 'ready', pinned: true, bytes: 75, savedAt: 1 },
        { key: 'quest:20', sourceId: '20', type: 'quest', route: '/quests/saved', title: 'Saved quest', status: 'ready', pinned: false, bytes: 25, savedAt: 1 },
      ],
      summary: { packageCount: 2, bytes: 100 },
      operations: [{
        key: 'article:10', sourceId: '10', type: 'article', route: '/articles/saved', title: 'Saved article',
        status: 'downloading', done: 1, total: 2, errorCode: null,
      }],
    });
    await render(<OfflineLibraryScreen />);
    const summary = screen.getByTestId('offline-active-filter-summary');
    expect(screen.getByRole('header', { name: 'offline:title' }).props['aria-level']).toBe(1);
    expect(screen.getByRole('button', { name: 'offline:open: Saved quest' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'offline:update: Saved quest' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'offline:remove: Saved quest' })).toBeNull();
    expect(screen.getByTestId('offline-more-quest:20')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'offline:cancel: Saved article' })).toBeTruthy();
    expect(summary).toHaveTextContent(/^offline:summary:2:/);
    await fireEvent.press(screen.getByRole('button', { name: 'offline:articles' }));
    expect(summary).toHaveTextContent(/^offline:summary:1:/);
    expect(screen.getByText('offline:progress:1/2')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'offline:maps' }));
    expect(summary).toHaveTextContent(/^offline:summary:0:/);
    expect(screen.getByText('offline:filteredEmptyTitle')).toBeTruthy();
    expect(screen.queryByText('offline:progress:1/2')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'offline:all' }));
    expect(summary).toHaveTextContent(/^offline:summary:2:/);
    expect(screen.getByText('Saved quest')).toBeTruthy();
  });

  it('keeps at most three labelled actions on a ready package and moves pin and remove into the menu', async () => {
    const originalOS = Platform.OS;
    (Platform.OS as string) = 'android';
    const setPinned = jest.fn();
    const remove = jest.fn();
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      setPinned,
      remove,
      items: [
        { key: 'quest:20', sourceId: '20', type: 'quest', route: '/quests/saved', title: 'Saved quest', status: 'ready', pinned: false, bytes: 25, savedAt: 1 },
      ],
      summary: { packageCount: 1, bytes: 25 },
    });
    try {
    await render(<OfflineLibraryScreen />);
    const group = screen.getByTestId('offline-package-actions-quest:20');
    const labelled = within(group).getAllByRole('button').filter(
      (button) => button.props.accessibilityLabel !== 'common:screenHeader.more',
    );
    expect(labelled).toHaveLength(2);
    expect(labelled.map((button) => button.props.accessibilityLabel)).toEqual([
      'offline:update: Saved quest',
      'offline:open: Saved quest',
    ]);
    expect(screen.queryByRole('button', { name: 'offline:pin: Saved quest' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'offline:remove: Saved quest' })).toBeNull();

    await fireEvent.press(screen.getByTestId('offline-more-quest:20'));
    await fireEvent.press(screen.getByTestId('offline-menu-pin-quest:20'));
    expect(setPinned).toHaveBeenCalledWith('quest:20', true);
    await fireEvent.press(screen.getByTestId('offline-more-quest:20'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('offline-menu-remove-quest:20'));
    });
    expect(remove).toHaveBeenCalledWith('quest:20');
    } finally {
      (Platform.OS as string) = originalOS;
    }
  });

  it.each(['web', 'android'] as const)('reports the saved article capability on %s (#4104)', async (platform) => {
    const originalOS = Platform.OS;
    (Platform.OS as string) = platform;
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [
        { key: 'article:10', sourceId: '10', type: 'article', route: '/articles/saved', title: 'Saved article', status: 'ready', pinned: true, bytes: 75, savedAt: 1 },
        { key: 'quest:20', sourceId: '20', type: 'quest', route: '/quests/saved', title: 'Saved quest', status: 'ready', pinned: false, bytes: 25, savedAt: 1 },
        { key: 'map-region:30', sourceId: '30', type: 'map-region', route: '/map', title: 'Old map', status: 'ready', pinned: true, bytes: 21, savedAt: 1 },
        { key: 'article:40', sourceId: '40', type: 'article', route: '/articles/failed', title: 'Failed article', status: 'failed', pinned: false, bytes: 0, savedAt: 1 },
      ],
      summary: { packageCount: 4, bytes: 121 },
      operations: [{
        key: 'quest:50', sourceId: '50', type: 'quest', route: '/quests/loading', title: 'Saving another quest',
        status: 'downloading', done: 1, total: 3, errorCode: null,
      }],
    });
    try {
      await render(<OfflineLibraryScreen />);
      const article = screen.getByTestId('offline-item-article:10');
      const quest = screen.getByTestId('offline-item-quest:20');
      if (platform === 'web') {
        expect(article).toHaveTextContent(/offline:openTabRequired.*offline:webOfflineReopenLimit/);
        expect(quest).toHaveTextContent(/offline:openTabRequired.*offline:webOfflineReopenLimit/);
        expect(screen.getByTestId('offline-item-map-region:30')).toHaveTextContent(/offline:webMapRegionDescription/);
        expect(article).not.toHaveTextContent(/offline:availableOffline/);
        await fireEvent.press(screen.getByRole('button', { name: 'offline:openTabRequired' }));
        expect(screen.getByTestId('offline-active-filter-summary')).toHaveTextContent(/^offline:summary:3:/);
        expect(screen.queryByText('Failed article')).toBeNull();
        expect(screen.queryByText('Saving another quest')).toBeNull();
        await fireEvent.changeText(screen.getByTestId('offline-title-search'), 'saved quest');
        expect(screen.getByTestId('offline-active-filter-summary')).toHaveTextContent(/^offline:summary:1:/);
        expect(screen.getByText('Saved quest')).toBeTruthy();
        expect(screen.queryByText('Saved article')).toBeNull();
        await fireEvent.press(screen.getByRole('button', { name: 'offline:clearTitleSearch' }));
        expect(screen.getByTestId('offline-active-filter-summary')).toHaveTextContent(/^offline:summary:3:/);
        await fireEvent.press(screen.getByRole('button', { name: 'offline:articles' }));
        expect(screen.getByText('Failed article')).toBeTruthy();
        expect(screen.queryByText('Saved quest')).toBeNull();
      } else {
        expect(article).toHaveTextContent(/offline:availableOffline/);
        expect(quest).toHaveTextContent(/offline:recentAvailable/);
        expect(screen.queryByRole('button', { name: 'offline:openTabRequired' })).toBeNull();
      }
    } finally { (Platform.OS as string) = originalOS; }
  });

  it('waits for the web content and route modules before opening a saved travel', async () => {
    const originalOS = Platform.OS;
    (Platform.OS as string) = 'web';
    let resolvePreparation!: () => void;
    mockPrepareTravelOfflineOpen.mockReturnValue(new Promise<void>((resolve) => { resolvePreparation = resolve; }));
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [{ key: 'travel:42', sourceId: '42', type: 'travel', route: '/travels/saved', title: 'Saved', status: 'ready', pinned: true, bytes: 1, savedAt: 1 }],
    });
    try {
      await render(<OfflineLibraryScreen />);
      expect(screen.getByTestId('offline-item-travel:42')).toHaveTextContent(/offline:webTravelKeepTabOpen/);
      expect(screen.getByTestId('offline-item-travel:42')).not.toHaveTextContent(/offline:availableOffline/);
      const open = screen.getByRole('button', { name: 'offline:open: Saved' });
      await fireEvent.press(open);
      expect(mockPush).not.toHaveBeenCalled();
      await act(async () => { resolvePreparation(); });
      await fireEvent.press(open);
      expect(mockPush).toHaveBeenCalledWith('/travels/saved');
    } finally { (Platform.OS as string) = originalOS; }
  });

  it('retries failed web preparation before allowing travel navigation', async () => {
    const originalOS = Platform.OS;
    (Platform.OS as string) = 'web';
    mockPrepareTravelOfflineOpen.mockRejectedValueOnce(new Error('chunk unavailable')).mockResolvedValueOnce(undefined);
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [{ key: 'travel:42', sourceId: '42', type: 'travel', route: '/travels/saved', title: 'Saved', status: 'ready', pinned: true, bytes: 1, savedAt: 1 }],
    });
    try {
      await render(<OfflineLibraryScreen />);
      await fireEvent.press(await screen.findByRole('button', { name: 'offline:retry: Saved' }));
      expect(mockPush).not.toHaveBeenCalled();
      await fireEvent.press(await screen.findByRole('button', { name: 'offline:open: Saved' }));
      expect(mockPrepareTravelOfflineOpen).toHaveBeenCalledTimes(2);
      expect(mockPush).toHaveBeenCalledWith('/travels/saved');
    } finally { (Platform.OS as string) = originalOS; }
  });

  it('reports actual persisted travel photos, excluding unready and unrelated assets (#4181)', async () => {
    const travel = { type: 'travel', route: '/travels/saved', status: 'ready', pinned: true, bytes: 42, savedAt: 1 };
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [
        { ...travel, key: 'travel:1', sourceId: '1', title: 'No photos', includePhotos: true, assetCount: 0 },
        { ...travel, key: 'travel:2', sourceId: '2', title: 'Two photos', includePhotos: false, assetCount: 2 },
        { ...travel, key: 'travel:3', sourceId: '3', title: 'Unready', status: 'failed', assetCount: 5 },
        { ...travel, key: 'map-region:4', sourceId: '4', title: 'Old map', type: 'map-region', assetCount: 22 },
      ],
      summary: { packageCount: 4, bytes: 168 },
    });
    await render(<OfflineLibraryScreen />);
    expect(screen.getByTestId('offline-item-travel:1')).toHaveTextContent(/offline:copyWithoutPhotos/);
    expect(screen.getByTestId('offline-item-travel:2')).toHaveTextContent(/offline:copyPhotosSaved:2/);
    expect(screen.getByTestId('offline-item-travel:3')).not.toHaveTextContent(/offline:copyPhotosSaved/);
    expect(screen.getByTestId('offline-item-map-region:4')).not.toHaveTextContent(/offline:copyPhotosSaved/);
  });

  it('renders truthful download progress and cancels the active operation', async () => {
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      operations: [{
        key: 'travel:42',
        type: 'travel',
        sourceId: '42',
        route: '/travels/42',
        title: 'Saved route',
        status: 'downloading',
        done: 2,
        total: 5,
        errorCode: null,
        startedAt: 1,
      }],
    });

    await render(<OfflineLibraryScreen />);

    expect(screen.getByText('offline:progress:2/5')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'offline:cancel: Saved route' }));
    expect(mockCancelOperation).toHaveBeenCalledWith('travel:42');
  });

  it('renders storage-full as retryable and allows clearing the failed operation', async () => {
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      operations: [{
        key: 'article:7',
        type: 'article',
        sourceId: '7',
        route: '/articles/7',
        title: 'Saved article',
        status: 'failed',
        done: 1,
        total: 3,
        errorCode: 'OFFLINE_STORAGE_FULL',
        startedAt: 2,
      }],
    });

    await render(<OfflineLibraryScreen />);

    expect(screen.getByText('offline:storageFull')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'offline:retry: Saved article' }));
    expect(mockRetryOperation).toHaveBeenCalledWith('article:7');
    await fireEvent.press(screen.getByRole('button', { name: 'offline:remove: Saved article' }));
    expect(mockClearOperation).toHaveBeenCalledWith('article:7');
  });

  it('finds a saved title with two words without replacing the selected category (#4182)', async () => {
    const saved = { route: '/articles/saved', status: 'ready', pinned: true, bytes: 42, savedAt: 1 };
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [
        { ...saved, key: 'article:10', sourceId: '10', type: 'article', title: 'Włoska przygoda w podziemnej kopalni' },
        { ...saved, key: 'article:11', sourceId: '11', type: 'article', title: 'Inny artykuł' },
        { ...saved, key: 'quest:20', sourceId: '20', type: 'quest', title: 'Włoska kopalnia: quest' },
      ],
      summary: { packageCount: 3, bytes: 126 },
    });
    await render(<OfflineLibraryScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'offline:articles' }));
    const search = screen.getByTestId('offline-title-search');
    await fireEvent.changeText(search, '   WLOSKA  KOPAL ');
    expect(screen.getByText('Włoska przygoda w podziemnej kopalni')).toBeTruthy();
    expect(screen.queryByText('Inny artykuł')).toBeNull();
    expect(screen.queryByText('Włoska kopalnia: quest')).toBeNull();
    expect(screen.getByTestId('offline-active-filter-summary')).toHaveTextContent(/^offline:summary:1:/);

    await fireEvent.press(screen.getByRole('button', { name: 'offline:maps' }));
    expect(screen.getByText('offline:searchEmptyTitle')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'offline:clearTitleSearch' }));
    expect(screen.getByText('offline:filteredEmptyTitle')).toBeTruthy();
    expect(screen.queryByText('offline:searchEmptyTitle')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'offline:all' }));
    expect(screen.getByTestId('offline-active-filter-summary')).toHaveTextContent(/^offline:summary:3:/);
  });

});
