// Контракт редизайна контрола «Сохранить офлайн»: одна пилюля-чип держит все
// состояния (idle → busy → saved / failed), прогресс закрашивает фон, отмена стоит
// рядом в том же ряду, а сохранённая копия перестала быть тупиком — её можно удалить
// со страницы. Тач-таргет на mobile/native ≥44 (48 на Android) проверяем здесь,
// потому что headless-превью не переключает RN Web на мобильный брейкпоинт.
import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

const mockCancelOperation = jest.fn();
const mockRetryOperation = jest.fn(() => Promise.resolve());
const mockRemove = jest.fn(() => Promise.resolve());
const mockUseOfflineCatalog = jest.fn();
const mockUseResponsive = jest.fn(() => ({ isHydrated: true, isMobile: true }));
const mockConfirmAction = jest.fn(() => Promise.resolve(true));

jest.mock('@expo/vector-icons/Feather', () => {
  const MockFeather = () => null;
  return { __esModule: true, default: MockFeather };
});

jest.mock('@/components/ui/ActionListSheet', () => {
  const { Pressable, Text, View } = require('react-native');
  const MockSheet = ({
    visible,
    title,
    actions,
    children,
  }: {
    visible: boolean;
    title: string;
    actions: { key: string; label: string; onPress: () => void }[];
    children?: React.ReactNode;
  }) => {
    if (!visible) return null;
    return (
      <View testID="action-sheet">
        <Text>{title}</Text>
        {children}
        {actions.map((action) => (
          <Pressable key={action.key} accessibilityRole="button" onPress={action.onPress}>
            <Text>{action.label}</Text>
          </Pressable>
        ))}
      </View>
    );
  };
  return { __esModule: true, default: MockSheet };
});

jest.mock('@/hooks/useOfflineCatalog', () => ({
  useOfflineCatalog: (...args: unknown[]) => mockUseOfflineCatalog(...args),
}));

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => mockUseResponsive(),
}));

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    backgroundSecondary: '#f9f8f6',
    borderLight: 'rgba(0,0,0,0.03)',
    danger: '#9a6363',
    dangerDark: '#8a5353',
    dangerLight: '#f5f0f0',
    dangerSoft: 'rgba(154,99,99,0.08)',
    primary: '#7a9d8f',
    primaryAlpha30: '#7a9d8f30',
    primaryLight: '#f0f5f3',
    primaryText: '#547769',
    success: '#527d66',
    successDark: '#426d56',
    successLight: '#f0f5f2',
    successSoft: 'rgba(82,125,102,0.08)',
    textMuted: '#666',
  }),
}));

jest.mock('@/i18n/LocaleProvider', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => (
      key === 'offline:progress'
        ? `${String(values?.done)}/${String(values?.total)}`
        : key === 'offline:copyPhotosSaved'
          ? `${key}:${String(values?.photos)}`
          : key
    ),
  }),
}));

jest.mock('@/utils/confirmAction', () => ({
  confirmAction: (...args: unknown[]) => mockConfirmAction(...args),
}));

jest.mock('@/utils/toast', () => ({
  showToast: jest.fn(),
}));

import OfflineSaveControl from '@/components/offline/OfflineSaveControl';

const baseCatalogState = {
  items: [],
  summary: { packageCount: 0, pinnedCount: 0, recentCount: 0, bytes: 0 },
  operations: [],
  isLoading: false,
  refresh: jest.fn(),
  remove: mockRemove,
  setPinned: jest.fn(),
  cancelOperation: mockCancelOperation,
  retryOperation: mockRetryOperation,
  clearOperation: jest.fn(),
};

const savedManifest = {
  key: 'travel:42',
  type: 'travel',
  sourceId: '42',
  route: '/travels/42',
  title: 'Гродно за 1 день',
  status: 'ready',
  pinned: true,
  includePhotos: false,
  bytes: 2048,
};

const downloadingOperation = {
  key: 'travel:42',
  type: 'travel',
  sourceId: '42',
  route: '/travels/42',
  title: 'Гродно за 1 день',
  status: 'downloading',
  done: 3,
  total: 10,
  errorCode: null,
  startedAt: 1,
};

const renderControl = async (
  onSave = jest.fn(() => Promise.resolve()),
  props: { compact?: boolean; webTravelGpxAvailable?: boolean } = {},
) => {
  const view = await render(
    <OfflineSaveControl type="travel" sourceId={42} onSave={onSave} {...props} />,
  );
  return { ...view, onSave };
};

const chipHeight = () => {
  const flattened = require('react-native').StyleSheet.flatten(
    screen.getByTestId('offline-save-chip').props.style,
  );
  return flattened.minHeight as number;
};

describe('OfflineSaveControl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseOfflineCatalog.mockReturnValue(baseCatalogState);
    mockUseResponsive.mockReturnValue({ isHydrated: true, isMobile: true });
    mockConfirmAction.mockResolvedValue(true);
  });

  it.each([
    { includePhotos: true, assetCount: 0, expected: 'offline:copyWithoutPhotos' },
    { includePhotos: false, assetCount: 2, expected: 'offline:copyPhotosSaved:2' },
  ])('uses the saved asset count, not the photo preference ($assetCount) (#4181)', async ({ includePhotos, assetCount, expected }) => {
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [{ ...savedManifest, includePhotos, assetCount }],
    });
    const { onSave } = await renderControl();
    const chip = screen.getByTestId('offline-save-chip');
    expect(chip.props.accessibilityLabel).toBe(`offline:savedOffline · ${expected}`);
    await fireEvent.press(chip);
    expect(screen.getByTestId('offline-save-photo-summary')).toHaveTextContent(expected);
    expect(screen.getByText('offline:updateWithoutPhotos')).toBeTruthy();
    await fireEvent.press(screen.getByText('offline:updateWithPhotos'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(true));
  });

  it('restarts an interrupted download with its photo preference only after explicit click (#4522)', async () => {
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      operations: [{ key: 'travel:42', type: 'travel', sourceId: '42', status: 'failed',
        errorCode: 'OFFLINE_OPERATION_INTERRUPTED', resumeIncludePhotos: true }],
    });
    const { onSave } = await renderControl();
    expect(screen.getByText('offline:downloadInterrupted')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('offline-save-chip'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(true));
    expect(mockRetryOperation).not.toHaveBeenCalled();
  });

  it('предлагает сохранить и передаёт выбор «с фото» наружу', async () => {
    const { onSave } = await renderControl();

    expect(screen.getByText('offline:saveOffline')).toBeTruthy();
    expect(screen.queryByTestId('action-sheet')).toBeNull();

    await fireEvent.press(screen.getByTestId('offline-save-chip'));
    expect(screen.getByText('offline:saveTitle')).toBeTruthy();

    await fireEvent.press(screen.getByText('offline:withPhotos'));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(true);
    });
  });

  it.each(['web', 'ios'] as const)('shows the right travel offline notice on %s', async (os) => {
    const originalOS = Platform.OS;
    (Platform.OS as string) = os;
    try {
      await renderControl();
      const chip = screen.getByTestId('offline-save-chip');
      const expected = os === 'web' ? 'offline:webTravelKeepTabOpen' : 'offline:saveHint';
      expect(chip.props.accessibilityHint).toBe(expected);
      await fireEvent.press(chip);
      expect(screen.queryAllByText('offline:webTravelKeepTabOpen')).toHaveLength(os === 'web' ? 1 : 0);
      expect(screen.queryAllByText('offline:webTravelStorage')).toHaveLength(os === 'web' ? 1 : 0);
      expect(screen.queryAllByText('offline:webTravelPdfAlternative')).toHaveLength(os === 'web' ? 1 : 0);
      expect(screen.queryByText('offline:webTravelFileAlternatives')).toBeNull();
    } finally { (Platform.OS as string) = originalOS; }
  });

  it('offers GPX before download only when the route has the export', async () => {
    const originalOS = Platform.OS;
    (Platform.OS as string) = 'web';
    try {
      const { onSave } = await renderControl(undefined, { webTravelGpxAvailable: true });
      await fireEvent.press(screen.getByTestId('offline-save-chip'));
      expect(screen.getByText('offline:webTravelFileAlternatives')).toBeTruthy();
      expect(screen.queryByText('offline:webTravelPdfAlternative')).toBeNull();
      expect(onSave).not.toHaveBeenCalled();
    } finally { (Platform.OS as string) = originalOS; }
  });

  it('сохраняет только текст и маршрут, когда фото не нужны', async () => {
    const { onSave } = await renderControl();

    await fireEvent.press(screen.getByTestId('offline-save-chip'));
    await fireEvent.press(screen.getByText('offline:textAndRoute'));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(false);
    });
  });

  it('показывает прогресс закраской и отменяет загрузку соседней кнопкой', async () => {
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      operations: [downloadingOperation],
    });

    await renderControl();

    expect(screen.getByText('offline:saving · 3/10')).toBeTruthy();
    const fill = require('react-native').StyleSheet.flatten(
      screen.getByTestId('offline-save-progress').props.style,
    );
    expect(fill.width).toBe('30%');

    // Во время загрузки чип не открывает лист выбора — только отмена.
    await fireEvent.press(screen.getByTestId('offline-save-chip'));
    expect(screen.queryByTestId('action-sheet')).toBeNull();

    await fireEvent.press(screen.getByTestId('offline-save-cancel'));
    expect(mockCancelOperation).toHaveBeenCalledWith('travel:42');
  });

  it('объясняет нехватку места и повторяет загрузку по нажатию', async () => {
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      operations: [{
        ...downloadingOperation,
        status: 'failed',
        errorCode: 'OFFLINE_STORAGE_FULL',
      }],
    });

    await renderControl();

    expect(screen.getByText('offline:retry')).toBeTruthy();
    expect(screen.getByTestId('offline-save-error')).toHaveTextContent('offline:storageFull');
    expect(screen.queryByTestId('offline-save-cancel')).toBeNull();

    await fireEvent.press(screen.getByTestId('offline-save-chip'));
    expect(mockRetryOperation).toHaveBeenCalledWith('travel:42');
  });

  it('открывает библиотеку из сохранённой копии на web, не изменяя её', async () => {
    const originalOS = Platform.OS;
    (Platform.OS as string) = 'web';
    try {
      mockUseOfflineCatalog.mockReturnValue({ ...baseCatalogState, items: [savedManifest] });
      const { onSave } = await renderControl();
      await fireEvent.press(screen.getByTestId('offline-save-chip'));
      await fireEvent.press(screen.getByRole('button', { name: 'offline:settingsTitle' }));
      expect(mockPush).toHaveBeenCalledWith('/offline');
      expect(onSave).not.toHaveBeenCalled();
      expect(mockRemove).not.toHaveBeenCalled();
    } finally { (Platform.OS as string) = originalOS; }
  });

  it('даёт удалить сохранённую копию со страницы, а не только из библиотеки', async () => {
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [savedManifest],
    });

    await renderControl();

    expect(screen.getByText('offline:savedOffline')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('offline-save-chip'));
    expect(screen.getByText('offline:manageTitle')).toBeTruthy();

    await fireEvent.press(screen.getByText('offline:remove'));
    await waitFor(() => {
      expect(mockRemove).toHaveBeenCalledWith('travel:42');
    });
    expect(mockConfirmAction).toHaveBeenCalled();
  });

  it('оставляет копию, если удаление не подтвердили', async () => {
    mockUseOfflineCatalog.mockReturnValue({
      ...baseCatalogState,
      items: [savedManifest],
    });
    mockConfirmAction.mockResolvedValue(false);

    await renderControl();

    await fireEvent.press(screen.getByTestId('offline-save-chip'));
    await fireEvent.press(screen.getByText('offline:remove'));

    await waitFor(() => {
      expect(mockConfirmAction).toHaveBeenCalled();
    });
    expect(mockRemove).not.toHaveBeenCalled();
  });

  it('держит тач-таргет ≥44 на мобильном и на планшетной ширине native', async () => {
    await renderControl();
    expect(chipHeight()).toBeGreaterThanOrEqual(44);

    await screen.unmount();
    mockUseResponsive.mockReturnValue({ isHydrated: true, isMobile: false });
    await renderControl();
    expect(chipHeight()).toBeGreaterThanOrEqual(44);
  });

  // #1673: рядом со статусом под галереей чип стоит в одной строке, поэтому
  // теряет подпись — но не действие, не состояние и не доступное имя.
  it('в компактном виде прячет подпись, но остаётся квадратным тач-таргетом с тем же действием', async () => {
    await renderControl(undefined, { compact: true });

    expect(screen.queryByText('offline:saveOffline')).toBeNull();

    const chip = screen.getByLabelText('offline:saveOffline');
    const flattened = require('react-native').StyleSheet.flatten(chip.props.style);
    expect(flattened.minHeight).toBeGreaterThanOrEqual(44);
    expect(flattened.width).toBe(flattened.minHeight);
    expect(flattened.paddingHorizontal).toBe(0);

    await fireEvent.press(chip);
    expect(screen.getByText('offline:saveTitle')).toBeTruthy();
  });

  it('в компактном виде продолжает показывать состояние сохранённой копии', async () => {
    mockUseOfflineCatalog.mockReturnValue({ ...baseCatalogState, items: [savedManifest] });

    await renderControl(undefined, { compact: true });

    expect(screen.getByLabelText('offline:savedOffline')).toBeTruthy();
  });
});
