import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Platform, StyleSheet, type ViewStyle } from 'react-native';

const mockPush = jest.fn();
const mockCancelOperation = jest.fn();
const mockRetryOperation = jest.fn(() => Promise.resolve());
const mockClearOperation = jest.fn();
const mockUseOfflineCatalog = jest.fn();
let mockFocused = true;
let mockOwner: string | null = null;
let mockGeneration = 1;
let mockMark = 1;
const mockPrepareTravelOfflineOpen = jest.fn();
const mockReadAvailableSpace = jest.fn(async (): Promise<number | null> => null);
jest.mock('@/services/offline/offlineStorageSpace', () => ({
  readAvailableOfflineStorageBytes: () => mockReadAvailableSpace(),
}));
jest.mock('@/components/offline/prepareTravelOfflineOpen', () => ({
  prepareTravelOfflineOpen: () => mockPrepareTravelOfflineOpen(),
}));

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useIsFocused: () => mockFocused,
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
  const MockChip = ({ label, onPress, testID, style, selected }: { label: string; onPress: () => void; testID?: string; style?: ViewStyle; selected?: boolean }) => (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} testID={testID} style={style}>
      <Text>{label}</Text>
    </Pressable>
  );
  return { __esModule: true, default: MockChip };
});

jest.mock('@/components/ui/EmptyState', () => {
  const { Pressable, Text, View } = require('react-native');
  type MockAction = { label: string; onPress: () => void; testID?: string };
  const MockEmptyState = ({ title, action, secondaryAction, moreActions = [] }: { title: string; action?: MockAction; secondaryAction?: MockAction; moreActions?: MockAction[] }) => <View>
    <Text>{title}</Text>
    {[action, secondaryAction, ...moreActions].filter(Boolean).map(item => item && <Pressable key={item.testID} testID={item.testID} onPress={item.onPress} accessibilityRole="button"><Text>{item.label}</Text></Pressable>)}
  </View>;
  return { __esModule: true, default: MockEmptyState };
});

jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => mockGeneration, useAuthStore: { getState: () => ({ userId: mockOwner, isAuthenticated: mockOwner !== null }) } }));
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => mockMark }));

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ userId: mockOwner }),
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
          : ['offline:pinnedBytes', 'offline:temporaryBytes', 'offline:mapBytes', 'offline:partialBytes', 'offline:clearTemporaryDescription'].includes(key)
            ? `${key}:${String(values?.count ?? '')}:${String(values?.size)}`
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
    mockReadAvailableSpace.mockResolvedValue(null);
    mockUseOfflineCatalog.mockReturnValue(baseCatalogState);
  });

  it('offers only the selected empty catalog, without downloading or resetting the current filter (#4491)', async () => {
    await render(<OfflineLibraryScreen />);
    expect(screen.getByTestId('offline-browse-travel')).toBeTruthy();
    expect(screen.getByTestId('offline-browse-quest')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'offline:quests' }));
    expect(screen.queryByTestId('offline-browse-travel')).toBeNull();
    await fireEvent.press(screen.getByTestId('offline-browse-quest'));
    expect(mockPush).toHaveBeenLastCalledWith('/quests');
    expect(screen.getByTestId('offline-browse-quest')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'offline:maps' }));
    await fireEvent.press(screen.getByTestId('offline-browse-map-region'));
    expect(mockPush).toHaveBeenLastCalledWith('/map');
    expect(baseCatalogState.remove).not.toHaveBeenCalled();
    expect(baseCatalogState.setPinned).not.toHaveBeenCalled();
  });

  it('keeps the horizontal filter viewport compact while each full chip remains selectable (#4495)', async () => {
    const previousOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      await render(<OfflineLibraryScreen />);
      const container = screen.getByTestId('offline-category-filters');
      expect(StyleSheet.flatten(container.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 0 });
      expect(StyleSheet.flatten(container.props.contentContainerStyle)).toMatchObject({ alignItems: 'center' });
      expect(container.props.showsHorizontalScrollIndicator).toBe(true);
      for (const id of ['all', 'open-tab', 'travel', 'article', 'quest', 'map-region']) {
        expect(StyleSheet.flatten(screen.getByTestId(`offline-filter-${id}`).props.style)).toMatchObject({ minHeight: 44, flexShrink: 0 });
      }
      await fireEvent.press(screen.getByTestId('offline-filter-open-tab'));
      expect(screen.getByTestId('offline-filter-open-tab').props.accessibilityState.selected).toBe(true);
    } finally { Object.defineProperty(Platform, 'OS', { value: previousOS, configurable: true }); }
  });

  it('distinguishes known zero available storage from unavailable estimate and explains browser quota (#4657)', async () => {
    const previousOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      mockReadAvailableSpace.mockResolvedValueOnce(0);
      const view = await render(<OfflineLibraryScreen />);
      expect(await screen.findByText('offline:webAvailableSpace')).toBeTruthy();
      expect(screen.getByText('offline:webSpaceExplanation')).toBeTruthy();
      await view.unmount();
      mockReadAvailableSpace.mockResolvedValueOnce(null);
      const unknown = await render(<OfflineLibraryScreen />);
      expect(await screen.findByText('offline:spaceUnavailable')).toBeTruthy();
      expect(screen.queryByText('offline:webAvailableSpace')).toBeNull();
      await unknown.unmount();
    } finally { Object.defineProperty(Platform, 'OS', { value: previousOS, configurable: true }); }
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
        { key: 'quest:20', sourceId: '20', type: 'quest', authScope: 'public', route: '/quests/saved', title: 'Saved quest', status: 'ready', pinned: false, bytes: 25, savedAt: 1 },
      ],
      summary: { packageCount: 1, bytes: 25 },
    });
    try {
    await render(<OfflineLibraryScreen />);
    const group = screen.getByTestId('offline-package-actions-quest:20');
    expect(within(group).getByRole('button', { name: 'common:screenHeader.more: Saved quest' })).toBeTruthy();
    // The actions are a sibling of the icon and text row, not squeezed beside the icon.
    const [main, ...rest] = screen.getByTestId('offline-item-quest:20').children as Parameters<typeof within>[0][];
    expect(within(main).getByText('Saved quest')).toBeTruthy();
    expect(within(main).queryByRole('button')).toBeNull();
    expect(rest).toHaveLength(1);
    const labelled = within(group).getAllByRole('button').filter(
      (button) => button.props.accessibilityLabel !== 'common:screenHeader.more: Saved quest',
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
    expect(setPinned).toHaveBeenCalledWith('quest:20', true, expect.objectContaining({ currentUserId: null, expectedManifestJson: expect.any(String), isCurrent: expect.any(Function) }));
    await fireEvent.press(screen.getByTestId('offline-more-quest:20'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('offline-menu-remove-quest:20'));
    });
    expect(remove).toHaveBeenCalledWith('quest:20', expect.objectContaining({ currentUserId: null, expectedManifestJson: expect.any(String), isCurrent: expect.any(Function) }));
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
    // Icon and text share a row; the actions sit below it at the full card width.
    const card = screen.getByTestId('offline-operation-travel:42');
    const layout = card.children.map((child) => typeof child === 'string' ? null
      : (StyleSheet.flatten(child.props.style as ViewStyle) ?? {}));
    expect(layout).toHaveLength(2);
    expect(layout[0]).toMatchObject({ flexDirection: 'row' });
    const [main, actions] = card.children as Parameters<typeof within>[0][];
    expect(within(main).getByText('Saved route')).toBeTruthy();
    expect(within(main).queryByRole('button')).toBeNull();
    expect(within(actions).getByRole('button', { name: 'offline:cancel: Saved route' })).toBeTruthy();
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

  it('reopens interrupted source only on explicit continue and keeps previous ready copy (#4522)', async () => {
    const item = { key: 'travel:42', type: 'travel', sourceId: '42', route: '/travels/42', title: 'Saved route' };
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [{ ...item, title: 'Previous copy', status: 'ready', pinned: true, bytes: 42, savedAt: 1 }],
      operations: [{ ...item, status: 'failed', errorCode: 'OFFLINE_OPERATION_INTERRUPTED', startedAt: 2, done: 0, total: 1 }],
      summary: { packageCount: 1, bytes: 42 },
    });
    await render(<OfflineLibraryScreen />);
    expect(screen.getByText('offline:downloadInterrupted')).toBeTruthy();
    expect(screen.getByText('Previous copy')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockRetryOperation).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'offline:continueDownload: Saved route' }));
    expect(mockPush).toHaveBeenCalledWith('/travels/42');
    expect(mockRetryOperation).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'offline:cancel: Saved route' }));
    expect(mockClearOperation).toHaveBeenCalledWith('travel:42');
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

describe('offline library storage and clearing (#4563–4565)', () => {
  const item = (key: string, bytes: number, pinned = false, type = 'quest', updatedAt = 1) => ({
    key, sourceId: key, type, route: `/quests/${key}`, title: key, status: 'ready', pinned, bytes, updatedAt, savedAt: 1,
  });
  const removeTemporary = jest.fn(async () => 2);
  const confirm = jest.mocked(require('@/utils/confirmAction').confirmAction);
  beforeEach(() => {
    jest.clearAllMocks();
    require('@/services/offline/offlineLibraryView').setOfflineLibrarySort('recent');
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [item('small', 10, false, 'quest', 3), item('big', 100, false, 'quest', 2), item('pinned', 30, true), item('map', 40, true, 'map-region')],
      removeTemporary,
    });
  });
  it('shows exclusive totals and unknown size rather than a second zero-byte copy', async () => {
    mockUseOfflineCatalog.mockReturnValue({ ...baseCatalogState, items: [item('small', 10), item('unknown', NaN), item('pinned', 30, true), item('map', 40, true, 'map-region')] });
    await render(<OfflineLibraryScreen />);
    expect(screen.getByText(/^offline:pinnedBytes:/)).toHaveTextContent(/30/);
    expect(screen.getByText(/^offline:temporaryBytes:/)).toHaveTextContent(/offline:partialBytes/);
    expect(screen.getByText(/^offline:mapBytes:/)).toHaveTextContent(/40/);
    expect(screen.getByText(/offline:unknownBytes/)).toBeTruthy();
  });
  it('cancels without deletion, then confirms only the two temporary copies', async () => {
    confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await render(<OfflineLibraryScreen />);
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'offline:clearTemporary' })); });
    expect(removeTemporary).not.toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining(':2:') }));
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'offline:clearTemporary' })); });
    expect(removeTemporary).toHaveBeenCalledWith([expect.objectContaining({ key: 'small' }), expect.objectContaining({ key: 'big' })], null, expect.any(Function));
  });
  it('keeps web summary and sort, but never offers uncoordinated bulk deletion', async () => {
    const originalOS = Platform.OS;
    (Platform.OS as string) = 'web';
    try {
      await render(<OfflineLibraryScreen />);
      expect(screen.getByText('offline:webAccountedStorage')).toBeTruthy();
      expect(screen.getByText('offline:clearTemporaryUnsupported')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'offline:sortSize' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'offline:clearTemporary' })).toBeNull();
      expect(removeTemporary).not.toHaveBeenCalled();
    } finally { (Platform.OS as string) = originalOS; }
  });
  it('sorts within each section without changing type filter and remembers the sort on route re-entry', async () => {
    const view = await render(<OfflineLibraryScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'offline:quests' }));
    await fireEvent.press(screen.getByRole('button', { name: 'offline:sortSize' }));
    expect(screen.queryByText('map')).toBeNull();
    const cards = screen.getAllByTestId(/^offline-item-/).map(node => node.props.testID);
    expect(cards).toEqual(['offline-item-pinned', 'offline-item-big', 'offline-item-small']);
    await view.unmount();
    await render(<OfflineLibraryScreen />);
    expect(screen.getAllByTestId(/^offline-item-/).map(node => node.props.testID)).toEqual([
      'offline-item-map', 'offline-item-pinned', 'offline-item-big', 'offline-item-small',
    ]);
  });
});


describe('offline compact menu delayed native action scope (#5346)', () => {
  const originalOS = Platform.OS;
  const saved = { key: 'quest:20', sourceId: '20', type: 'quest', authScope: 'user:42', route: '/quests/saved', title: 'Saved quest', status: 'ready', pinned: false, bytes: 25, savedAt: 1 };
  const remove = jest.fn(async () => undefined);
  const setPinned = jest.fn(async () => undefined);
  const confirm = jest.mocked(require('@/utils/confirmAction').confirmAction);
  const deleteMap = jest.mocked(require('@/services/offline/mapOfflineAdapter').deleteMapRegionOffline);
  const catalog = (item = saved, operations: unknown[] = []) => mockUseOfflineCatalog.mockReturnValue({ ...baseCatalogState, items: [item], operations, remove, setPinned });
  const drainDismiss = () => act(async () => { jest.advanceTimersByTime(450); });
  const choose = async (action: 'pin' | 'remove', key = saved.key) => {
    await fireEvent.press(screen.getByTestId(`offline-more-${key}`));
    await fireEvent.press(screen.getByTestId(`offline-menu-${action}-${key}`));
  };
  beforeEach(() => {
    jest.clearAllMocks(); jest.useFakeTimers(); (Platform.OS as string) = 'ios';
    mockFocused = true; mockOwner = '42'; mockGeneration = 1; mockMark = 1; catalog();
    mockReadAvailableSpace.mockResolvedValue(null);
  });
  afterEach(() => {
    jest.useRealTimers(); (Platform.OS as string) = originalOS;
    mockFocused = true; mockOwner = null; mockGeneration = 1; mockMark = 1;
  });

  it('executes a valid pin only once after the sheet dismisses, with the original identity and manifest', async () => {
    await render(<OfflineLibraryScreen />);
    await choose('pin');
    expect(setPinned).not.toHaveBeenCalled();
    await drainDismiss();
    expect(setPinned).toHaveBeenCalledTimes(1);
    expect(setPinned).toHaveBeenCalledWith(saved.key, true, expect.objectContaining({ currentUserId: '42', expectedManifestJson: JSON.stringify(saved), isCurrent: expect.any(Function) }));
    await drainDismiss();
    expect(setPinned).toHaveBeenCalledTimes(1);
  });

  it.each(['different owner', 'same owner ABA', 'token write', 'focus ABA', 'replaced manifest', 'active operation'] as const)('rejects a delayed pin after %s', async mutation => {
    const view = await render(<OfflineLibraryScreen />);
    await choose('pin');
    if (mutation === 'different owner') { mockOwner = '7'; catalog({...saved, authScope:'user:7'}); await view.rerender(<OfflineLibraryScreen />); }
    if (mutation === 'same owner ABA') mockGeneration++;
    if (mutation === 'token write') mockMark++;
    if (mutation === 'focus ABA') { mockFocused = false; await view.rerender(<OfflineLibraryScreen />); mockFocused = true; await view.rerender(<OfflineLibraryScreen />); }
    if (mutation === 'replaced manifest') { catalog({...saved, pinned:true}); await view.rerender(<OfflineLibraryScreen />); }
    if (mutation === 'active operation') { catalog(saved, [{ key:saved.key, type:'quest', route:saved.route, title:saved.title, status:'downloading', done:1,total:2 }]); await view.rerender(<OfflineLibraryScreen />); }
    await drainDismiss();
    expect(setPinned).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('retires an open menu when a fresh package replaces the manifest before choosing an action', async () => {
    const view = await render(<OfflineLibraryScreen />);
    await fireEvent.press(screen.getByTestId(`offline-more-${saved.key}`));
    expect(screen.getByTestId(`offline-menu-remove-${saved.key}`)).toBeTruthy();
    catalog({...saved, savedAt:2}); await view.rerender(<OfflineLibraryScreen />);
    expect(screen.queryByTestId(`offline-menu-remove-${saved.key}`)).toBeNull();
  });

  it.each(['owner ABA','replaced map','active operation','focus loss','cancel','current'] as const)('rechecks map remove authorization after confirmation: %s', async mutation => {
    const item = {...saved, key:'map-region:30', type:'map-region', sourceId:'30', authScope:'public'};
    catalog(item);
    let resolve!: (value: boolean) => void;
    confirm.mockReturnValueOnce(new Promise<boolean>(r => { resolve = r; }));
    const view = await render(<OfflineLibraryScreen />);
    await choose('remove',item.key);
    expect(confirm).not.toHaveBeenCalled();
    await drainDismiss();
    expect(confirm).toHaveBeenCalledTimes(1);
    if (mutation === 'owner ABA') mockGeneration++;
    if (mutation === 'replaced map') { catalog({...item, savedAt:2}); await view.rerender(<OfflineLibraryScreen />); }
    if (mutation === 'active operation') { catalog(item, [{key:item.key,type:item.type,route:item.route,title:item.title,status:'downloading',done:1,total:2}]); await view.rerender(<OfflineLibraryScreen />); }
    if (mutation === 'focus loss') { mockFocused = false; await view.rerender(<OfflineLibraryScreen />); }
    await act(async () => { resolve(mutation !== 'cancel'); });
    if (mutation === 'current') expect(deleteMap).toHaveBeenCalledWith('30', expect.objectContaining({ currentUserId:'42', expectedManifestJson:JSON.stringify(item) }));
    else expect(deleteMap).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    await drainDismiss();
    expect(deleteMap).toHaveBeenCalledTimes(mutation === 'current' ? 1 : 0);
  });
});
