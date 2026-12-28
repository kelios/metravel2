import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { Stack, type Href, useIsFocused, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import ActionListSheet, { type ActionListSheetItem } from '@/components/ui/ActionListSheet';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import Chip from '@/components/ui/Chip';
import EmptyState from '@/components/ui/EmptyState';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useAuth } from '@/context/AuthContext';
import { useOfflineCatalog } from '@/hooks/useOfflineCatalog';
import { useThemedColors } from '@/hooks/useTheme';
import { formatDate, formatInteger } from '@/i18n/format';
import { translatePlural } from '@/i18n';
import { formatFileSize } from '@/utils/fileSize';
import { useTranslation } from '@/i18n/LocaleProvider';
import type { OfflineContentType, OfflinePackageManifest } from '@/services/offline/types';
import { deleteMapRegionOffline } from '@/services/offline/mapOfflineAdapter';
import { confirmAction } from '@/utils/confirmAction';
import { webTouchScrollStyle } from '@/utils';
import { translate as i18nT } from '@/i18n';
import { routeMetadata } from '@/utils/seoRoutes/routeMetadata';
import { prepareTravelOfflineOpen } from '@/components/offline/prepareTravelOfflineOpen';
import { canClearTemporaryOfflineSafely, getSavedTravelPhotoCount, type OfflinePackageMutationScope } from '@/services/offline/offlineCatalog';
import { canClearTemporaryOffline, getOfflineLibrarySort, measuredOfflineBytes, offlineBytes,
  offlineStorageBreakdown, setOfflineLibrarySort, sortOfflinePackages, type OfflineLibrarySort } from '@/services/offline/offlineLibraryView';
import { readAvailableOfflineStorageBytes } from '@/services/offline/offlineStorageSpace';
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore';
import { getSessionWriteMark } from '@/utils/authTokenStore';
import { getAuthTransitionRevision, isAuthTransitionBlocked } from '@/utils/authTransition';

type Filter = 'all' | 'open-tab' | OfflineContentType;
type PackageIntent = {
  item: OfflinePackageManifest;
  owner: string | null;
  manifestJson: string;
  generation: number;
  mark: number;
  transition: number;
  started: boolean;
  confirmation: AbortController;
};
const itemAction = (label: string, title: string) => ({
  label,
  accessibilityLabel: `${label}: ${title}`,
});


const FILTERS: Array<{ value: Filter; labelKey: 'all' | 'openTabRequired' | 'travels' | 'articles' | 'quests' | 'games' | 'maps' }> = [
  { value: 'all', labelKey: 'all' },
  { value: 'open-tab', labelKey: 'openTabRequired' },
  { value: 'travel', labelKey: 'travels' },
  { value: 'article', labelKey: 'articles' },
  { value: 'quest', labelKey: 'quests' },
  { value: 'game', labelKey: 'games' },
  { value: 'map-region', labelKey: 'maps' },
];

const SAVE_CATALOGS = [
  { type: 'travel', route: '/search', labelKey: 'travels' },
  { type: 'article', route: '/articles', labelKey: 'articles' },
  { type: 'quest', route: '/quests', labelKey: 'quests' },
  { type: 'game', route: '/games', labelKey: 'games' },
  { type: 'map-region', route: '/map', labelKey: 'maps' },
] as const;

// Local title filtering does not use catalog quest-query rules or requests.
// A Polish Ł does not decompose under NFD, so fold it explicitly for titles.
const normalizeOfflineTitle = (value: string) => value
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[-‐‑–—_.,;:!?'’"«»()/]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/ł/g, 'l');

export default function OfflineLibraryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const isFocused = useIsFocused();
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { userId } = useAuth();
  const {
    items,
    operations,
    isLoading,
    remove,
    removeTemporary,
    setPinned,
    cancelOperation,
    retryOperation,
    clearOperation,
  } = useOfflineCatalog(userId);
  const [filter, setFilter] = useState<Filter>('all');
  const [packageMenu, setPackageMenu] = useState<PackageIntent | null>(null);
  const [packageMenuOpen, setPackageMenuOpen] = useState(false);
  const packageIntent = useRef<PackageIntent | null>(null);
  const storage = offlineStorageBreakdown(items);
  const [availableBytes, setAvailableBytes] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (!isFocused || isLoading) return;
    let current = true;
    setAvailableBytes(undefined);
    void readAvailableOfflineStorageBytes().then(bytes => { if (current) setAvailableBytes(bytes); });
    return () => { current = false; };
  }, [isFocused, isLoading, storage.total.bytes, storage.total.unknown, items.length]);
  const [sort, setSort] = useState(getOfflineLibrarySort);
  const [clearing, setClearing] = useState(false);
  const [clearNotice, setClearNotice] = useState(false);
  const bulkLock = useRef(false);
  const focusRef = useRef(isFocused);
  focusRef.current = isFocused;
  const bulkConfirmation = useRef<AbortController | null>(null);
  useEffect(() => {
    focusRef.current = isFocused;
    setClearNotice(false);
    if (!bulkLock.current) setClearing(false);
    return () => { focusRef.current = false; bulkConfirmation.current?.abort(); };
  }, [isFocused, userId]);
  const changeSort = (next: OfflineLibrarySort) => {
    setOfflineLibrarySort(next);
    setSort(next);
  };
  const isWeb = Platform.OS === 'web';
  const [travelReaderState, setTravelReaderState] = useState<'loading' | 'ready' | 'failed'>(Platform.OS === 'web' ? 'loading' : 'ready');
  const [titleQuery, setTitleQuery] = useState('');
  const titleSearchInput = useRef<TextInputInstance>(null);
  const restoreTitleSearchFocus = useRef(false);
  useLayoutEffect(() => {
    if (titleQuery || !restoreTitleSearchFocus.current) return;
    restoreTitleSearchFocus.current = false;
    const input = titleSearchInput.current;
    if (typeof HTMLElement !== 'undefined' && input instanceof HTMLElement) {
      input.focus({ preventScroll: true });
    } else {
      input?.focus();
    }
  }, [titleQuery]);
  const titleTerms = useMemo(() => normalizeOfflineTitle(titleQuery).split(' ').filter(Boolean), [titleQuery]);
  const hasTitleQuery = titleTerms.length > 0;
  const matchesTitle = (item: { title: string }) => {
    if (!hasTitleQuery) return true;
    const title = normalizeOfflineTitle(item.title);
    return titleTerms.every((term) => title.includes(term));
  };
  const hasSavedTravel = items.some((item) => item.type === 'travel' && item.status === 'ready');
  const prepareTravelReader = useCallback(async () => {
    setTravelReaderState('loading');
    try {
      await prepareTravelOfflineOpen();
      setTravelReaderState('ready');
    } catch {
      setTravelReaderState('failed');
    }
  }, []);
  useEffect(() => {
    if (Platform.OS === 'web' && hasSavedTravel) void prepareTravelReader();
  }, [hasSavedTravel, prepareTravelReader]);

  const operationKeys = useMemo(() => new Set(operations.filter(item => item.errorCode !== 'OFFLINE_OPERATION_INTERRUPTED' && item.errorCode !== 'OFFLINE_JOURNAL_CLEANUP_FAILED').map((item) => item.key)), [operations]);
  const matchingPackages = useMemo(
    () => {
      if (filter === 'all') return items;
      if (filter === 'open-tab') {
        return items.filter((item) => item.status === 'ready' && !operationKeys.has(item.key));
      }
      return items.filter((item) => item.type === filter);
    },
    [filter, items, operationKeys],
  );
  const searchedPackages = hasTitleQuery ? matchingPackages.filter(matchesTitle) : matchingPackages;
  const filtered = searchedPackages.filter((item) => !operationKeys.has(item.key));
  const filteredOperations = operations.filter(
    (item) => (filter === 'all' || item.type === filter) && matchesTitle(item),
  );
  const pinned = sortOfflinePackages(filtered.filter((item) => item.pinned), sort);
  const recent = sortOfflinePackages(filtered.filter((item) => !item.pinned), sort);
  const temporary = items.filter(item => canClearTemporaryOffline(item) && !operationKeys.has(item.key));
  const sizeLabel = (size: ReturnType<typeof offlineBytes>) => size.unknown
    ? t(isWeb ? 'offline:webPartialBytes' : 'offline:partialBytes', { size: formatFileSize(size.bytes), count: formatInteger(size.unknown) })
    : formatFileSize(size.bytes);
  // Active operations are shown separately; they do not add another package to the count.
  const packageCount = searchedPackages.length;
  const packageBytes = filter === 'all' && !hasTitleQuery ? storage.total : offlineBytes(searchedPackages);
  const objectLabel = translatePlural('offline:objectNoun', packageCount);
  const isFilteredEmpty = filter !== 'all' && (items.length > 0 || operations.length > 0);
  const filterLabels = useMemo(() => ({
    all: t('offline:all'),
    openTabRequired: t('offline:openTabRequired'),
    travels: t('offline:travels'),
    articles: t('offline:articles'),
    quests: t('offline:quests'),
    games: t('offline:games'),
    maps: t('offline:maps'),
  }), [t]);


  // The compact sheet defers actions on iOS; an item key alone is not
  // authority to mutate whichever package/account later owns that key.
  const committedCatalog = useRef<{ items: typeof items; operations: typeof operations; owner: string | null; focused: boolean; loading: boolean } | null>(null);
  const packageIsCurrent = useCallback((intent: PackageIntent) => {
    const committed = committedCatalog.current;
    const auth = useAuthStore.getState();
    if (packageIntent.current !== intent || intent.confirmation.signal.aborted || !committed?.focused || committed.loading || bulkLock.current
      || committed.owner !== intent.owner || (auth.userId == null ? null : String(auth.userId)) !== intent.owner
      || auth.isAuthenticated !== Boolean(intent.owner) || isAuthTransitionBlocked()
      || getAuthSessionGeneration() !== intent.generation || getSessionWriteMark() !== intent.mark
      || getAuthTransitionRevision() !== intent.transition || committed.operations.some(operation => operation.key === intent.item.key)) return false;
    const current = committed.items.filter(item => item.key === intent.item.key);
    return current.length === 1 && JSON.stringify(current[0]) === intent.manifestJson
      && (current[0].authScope === 'public' || (intent.owner !== null && current[0].authScope === `user:${intent.owner}`));
  }, []);
  const finishPackageIntent = useCallback((intent: PackageIntent) => {
    if (packageIntent.current !== intent) return;
    packageIntent.current = null;
    intent.confirmation.abort();
    setPackageMenuOpen(false);
    setPackageMenu(null);
  }, []);
  useLayoutEffect(() => {
    committedCatalog.current = { items, operations, owner: userId == null ? null : String(userId), focused: isFocused, loading: isLoading };
    const intent = packageIntent.current;
    if (intent && !packageIsCurrent(intent)) finishPackageIntent(intent);
  });
  useLayoutEffect(() => () => {
    committedCatalog.current = null;
    packageIntent.current?.confirmation.abort();
    packageIntent.current = null;
  }, []);

  const capturePackageIntent = (item: OfflinePackageManifest): PackageIntent | null => {
    const previous = packageIntent.current;
    if (previous?.started) return null;
    if (previous) finishPackageIntent(previous);
    const intent: PackageIntent = {
      item, owner: userId == null ? null : String(userId), manifestJson: JSON.stringify(item),
      generation: getAuthSessionGeneration(), mark: getSessionWriteMark(), transition: getAuthTransitionRevision(),
      started: false, confirmation: new AbortController(),
    };
    packageIntent.current = intent;
    if (packageIsCurrent(intent)) return intent;
    finishPackageIntent(intent);
    return null;
  };
  const openPackageMenu = (item: OfflinePackageManifest) => {
    if (item.status !== 'ready') return;
    const intent = capturePackageIntent(item);
    if (!intent) return;
    setPackageMenu(intent);
    setPackageMenuOpen(true);
  };
  const runPackageAction = async (intent: PackageIntent, action: 'pin' | 'remove') => {
    if (intent.started || !packageIsCurrent(intent)) return;
    intent.started = true;
    const scope: OfflinePackageMutationScope = {
      expectedManifestJson: intent.manifestJson,
      currentUserId: intent.owner,
      isCurrent: () => packageIsCurrent(intent),
    };
    try {
      if (action === 'pin') {
        await setPinned(intent.item.key, !intent.item.pinned, scope);
      } else {
        const confirmed = await confirmAction({
          title: t('offline:removeTitle'), message: t('offline:removeDescription'),
          confirmText: t('offline:remove'), cancelText: t('offline:cancel'), signal: intent.confirmation.signal,
        });
        if (!confirmed || !packageIsCurrent(intent)) return;
        if (intent.item.type === 'map-region') await deleteMapRegionOffline(intent.item.sourceId, scope);
        else await remove(intent.item.key, scope);
      }
    } finally { finishPackageIntent(intent); }
  };
  const handleRemove = (item: OfflinePackageManifest) => {
    const intent = capturePackageIntent(item);
    if (intent) void runPackageAction(intent, 'remove');
  };

  const handleClearTemporary = async () => {
    if (bulkLock.current || packageIntent.current?.started || isLoading || !temporary.length || !canClearTemporaryOfflineSafely()) return;
    const generation = getAuthSessionGeneration();
    const mark = getSessionWriteMark();
    const owner = userId ?? null;
    const isCurrent = () => {
      const auth = useAuthStore.getState();
      return focusRef.current && (auth.userId ?? null) === owner
        && auth.isAuthenticated === Boolean(owner)
        && getAuthSessionGeneration() === generation && getSessionWriteMark() === mark;
    };
    if (!isCurrent()) return;
    const confirmation = new AbortController();
    bulkConfirmation.current = confirmation;
    bulkLock.current = true;
    setClearing(true);
    setClearNotice(false);
    try {
      if (!await confirmAction({
        title: t('offline:clearTemporaryTitle'),
        message: t('offline:clearTemporaryDescription', {
          count: formatInteger(temporary.length), size: sizeLabel(offlineBytes(temporary)),
        }),
        confirmText: t('offline:remove'), cancelText: t('offline:cancel'), signal: confirmation.signal,
      }) || confirmation.signal.aborted || !isCurrent()) return;
      const count = await removeTemporary(temporary, owner, () => !confirmation.signal.aborted && isCurrent());
      if (isCurrent()) setClearNotice(count !== temporary.length);
    } catch {
      if (isCurrent()) setClearNotice(true);
    } finally {
      bulkLock.current = false;
      bulkConfirmation.current = null;
      if (focusRef.current) setClearing(false);
    }
  };

  const renderPhotoSummary = (item: OfflinePackageManifest) => {
    const photoCount = getSavedTravelPhotoCount(item);
    if (photoCount === undefined) return null;
    return (
      <Text style={styles.cardMeta}>
        {photoCount === 0
          ? t('offline:copyWithoutPhotos')
          : t('offline:copyPhotosSaved', { photos: formatInteger(photoCount) })}
      </Text>
    );
  };

  const renderSection = (title: string, sectionItems: OfflinePackageManifest[]) => {
    if (!sectionItems.length) return null;
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {sectionItems.map((item) => (
          <View key={item.key} style={styles.card} testID={`offline-item-${item.key}`}>
            <View style={styles.cardMain}>
              <View style={styles.cardIcon}>
                <Feather
                  name={item.type === 'game' ? 'play' : item.type === 'map-region' ? 'map' : item.type === 'quest' ? 'flag' : item.type === 'article' ? 'book-open' : 'navigation'}
                  size={20}
                  color={colors.primaryDark}
                />
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
                {item.status === 'ready' ? (
                  <Text style={styles.cardMeta}>
                    {isWeb
                      ? t('offline:openTabRequired')
                      : item.pinned ? t('offline:availableOffline') : t('offline:recentAvailable')}
                    {' · '}{measuredOfflineBytes(item) === null ? t('offline:unknownBytes') : formatFileSize(item.bytes)}
                  </Text>
                ) : (
                  <Text style={[styles.cardMeta, item.status === 'failed' && { color: colors.danger }]}>
                    {item.status === 'failed' ? t('offline:saveFailed') : t('offline:saving')}
                  </Text>
                )}
                {isWeb && item.status === 'ready' ? (
                  <Text style={styles.cardMeta}>
                    {item.type === 'travel'
                      ? t('offline:webTravelKeepTabOpen')
                      : item.type === 'map-region'
                        ? t('offline:webMapRegionDescription')
                        : t('offline:webOfflineReopenLimit')}
                  </Text>
                ) : null}
                <Text style={styles.cardMeta}>
                  {t('offline:updated', {
                    date: formatDate(item.updatedAt ?? item.savedAt, { day: 'numeric', month: 'short' }),
                  })}
                </Text>
                {renderPhotoSummary(item)}
              </View>
            </View>
            {/*
              Готовый пакет, 320 / 360 / 390. Ряд идёт под строкой «иконка + текст» во всю ширину
              карточки: ≈ 242 px на 320 (320 − поля страницы 48 − поля и рамка карточки 30).
              Рядом с иконкой было 186 px, и «⋯» уходил на вторую строку.
              | действие | ранг | вариант | 320 | 360 | 390 |
              | Обновить | вторичное | ghost | ряд | ряд | ряд |
              | Открыть | основное | primary | ряд, справа | ряд | ряд |
              | Закрепить | редкое | пункт листа | ⋯ | ⋯ | ⋯ |
              | Удалить | опасное | пункт листа, destructive, confirmAction | ⋯ | ⋯ | ⋯ |
              Неготовый пакет — «Повторить» и «Удалить» (уже два), без «⋯».
            */}
            <ButtonGroup style={styles.actions} testID={`offline-package-actions-${item.key}`}>
              {item.status === 'ready' ? (
                <Button
                  {...itemAction(t('offline:update'), item.title)}
                  variant="ghost"
                  onPress={() => router.push(item.route as Href)}
                />
              ) : (
                <Button
                  {...itemAction(t('offline:retry'), item.title)}
                  variant="secondary"
                  onPress={() => router.push(item.route as Href)}
                  icon={<Feather name="refresh-cw" size={16} color={colors.primaryDark} />}
                />
              )}
              {item.status === 'ready' ? (
                <Button
                  {...itemAction(item.type === 'travel' && travelReaderState === 'failed' ? t('offline:retry') : t('offline:open'), item.title)}
                  variant="primary"
                  loading={item.type === 'travel' && travelReaderState === 'loading'}
                  onPress={() => {
                    if (item.type === 'travel' && travelReaderState !== 'ready') {
                      if (travelReaderState === 'failed') void prepareTravelReader();
                      return;
                    }
                    router.push(item.route as Href);
                  }}
                />
              ) : (
                <Button
                  {...itemAction(t('offline:remove'), item.title)}
                  variant="danger-outline"
                  onPress={() => handleRemove(item)}
                />
              )}
              {item.status === 'ready' ? (
                <Button
                  iconOnly
                  variant="ghost"
                  {...itemAction(t('common:screenHeader.more'), item.title)}
                  testID={`offline-more-${item.key}`}
                  icon={<Feather name="more-horizontal" size={18} color={colors.text} />}
                  onPress={() => openPackageMenu(item)}
                />
              ) : null}
            </ButtonGroup>
          </View>
        ))}
      </View>
    );
  };

  // Empty-category actions are ordinary push navigation, never downloads.
  // The existing filter remains selected when returning on the same stack.
  const emptyCatalogActions = hasTitleQuery ? [] : SAVE_CATALOGS
    .filter(catalog => (!isWeb || catalog.type !== 'game') &&
      (filter === 'all' || filter === 'open-tab' || catalog.type === filter))
    .map(catalog => ({
      label: t('offline:browseCategory', { category: filterLabels[catalog.labelKey] }),
      testID: `offline-browse-${catalog.type}`,
      onPress: () => router.push(catalog.route as Href),
    }));

  const renderOperations = () => {
    if (!filteredOperations.length) return null;
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('offline:downloads')}</Text>
        {filteredOperations.map((operation) => (
          <View key={operation.key} style={styles.card} testID={`offline-operation-${operation.key}`}>
            <View style={styles.cardMain}>
              <View style={styles.cardIcon}>
                <Feather
                  name={operation.status === 'failed' ? 'alert-circle' : 'download-cloud'}
                  size={20}
                  color={operation.status === 'failed' ? colors.danger : colors.primaryDark}
                />
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle} numberOfLines={2}>{operation.title}</Text>
                <Text style={[styles.cardMeta, operation.status === 'failed' && { color: colors.danger }]}>
                  {operation.status === 'failed'
                    ? operation.errorCode === 'OFFLINE_OPERATION_INTERRUPTED'
                      ? t('offline:downloadInterrupted')
                      : operation.errorCode === 'OFFLINE_JOURNAL_CLEANUP_FAILED'
                        ? t('offline:journalCleanupFailed')
                        : operation.errorCode === 'OFFLINE_STORAGE_FULL'
                        ? t('offline:storageFull')
                        : t('offline:saveFailed')
                    : t('offline:progress', {
                      done: formatInteger(operation.done),
                      total: formatInteger(operation.total),
                    })}
                </Text>
              </View>
            </View>
            <ButtonGroup style={styles.actions}>
              {operation.status === 'failed' ? (
                <Button
                  {...itemAction(t(operation.errorCode === 'OFFLINE_OPERATION_INTERRUPTED' ? 'offline:continueDownload' : 'offline:retry'), operation.title)}
                  variant="secondary"
                  onPress={() => {
                    if (operation.errorCode === 'OFFLINE_OPERATION_INTERRUPTED') {
                      router.push(operation.route as Href);
                    } else {
                      void retryOperation(operation.key).catch(() => undefined);
                    }
                  }}
                />
              ) : (
                <Button
                  {...itemAction(t('offline:cancel'), operation.title)}
                  variant="ghost"
                  onPress={() => cancelOperation(operation.key)}
                />
              )}
              {operation.status === 'failed' && operation.errorCode !== 'OFFLINE_JOURNAL_CLEANUP_FAILED' ? (
                <Button
                  {...itemAction(t(operation.errorCode === 'OFFLINE_OPERATION_INTERRUPTED' ? 'offline:cancel' : 'offline:remove'), operation.title)}
                  variant="danger-outline"
                  onPress={() => clearOperation(operation.key)}
                />
              ) : null}
            </ButtonGroup>
          </View>
        ))}
      </View>
    );
  };

  const menuPackage = packageMenuOpen && packageMenu && items.some(item => item.key === packageMenu.item.key && JSON.stringify(item) === packageMenu.manifestJson) ? packageMenu.item : null;
  const packageMenuActions: ActionListSheetItem[] = menuPackage ? [
    {
      key: 'pin',
      label: menuPackage.pinned ? t('offline:unpin') : t('offline:pin'),
      icon: 'bookmark',
      accessibilityLabel: `${menuPackage.pinned ? t('offline:unpin') : t('offline:pin')}: ${menuPackage.title}`,
      onPress: () => { if (packageMenu) void runPackageAction(packageMenu, 'pin'); },
      testID: `offline-menu-pin-${menuPackage.key}`,
    },
    {
      key: 'remove',
      label: t('offline:remove'),
      icon: 'trash-2',
      destructive: true,
      accessibilityLabel: `${t('offline:remove')}: ${menuPackage.title}`,
      onPress: () => { if (packageMenu) void runPackageAction(packageMenu, 'remove'); },
      testID: `offline-menu-remove-${menuPackage.key}`,
    },
  ] : [];

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t('offline:title') }} />
      <ScrollView
        style={webTouchScrollStyle}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        {...(Platform.OS === 'web' ? {
          role: 'main' as const,
          nativeID: isFocused ? 'route-main-content' : undefined,
          tabIndex: -1 as const,
        } : {})}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.title} accessibilityRole="header" aria-level={1}>{t('offline:title')}</Text>
            <Text style={styles.subtitle} testID="offline-active-filter-summary" accessibilityLiveRegion="polite">
              {t('offline:summary', {
                count: formatInteger(packageCount),
                objects: objectLabel,
                size: sizeLabel(packageBytes),
              })}
            </Text>
          </View>
          <View style={styles.storageBadge}>
            <Feather name="hard-drive" size={16} color={colors.textMuted} />
            <Text style={styles.storageText}>{isLoading ? t('offline:loading') : t(isWeb ? 'offline:webAccountedStorage' : 'offline:storage', { size: sizeLabel(storage.total) })}</Text>
          </View>
        </View>

        {!isLoading && <View style={styles.section} testID="offline-storage-breakdown">
          <Text style={styles.cardMeta}>{t('offline:pinnedBytes', { size: sizeLabel(storage.pinned) })}</Text>
          <Text style={styles.cardMeta}>{t('offline:temporaryBytes', { size: sizeLabel(storage.recent) })}</Text>
          <Text style={styles.cardMeta}>{t('offline:mapBytes', { size: sizeLabel(storage.maps) })}</Text>
          <Text style={styles.cardMeta} testID="offline-available-storage">{availableBytes === undefined
            ? t('offline:checkingSpace')
            : availableBytes === null ? t('offline:spaceUnavailable')
              : t(isWeb ? 'offline:webAvailableSpace' : 'offline:nativeAvailableSpace', { size: formatFileSize(availableBytes) })}</Text>
          <Text style={styles.cardMeta}>{t(isWeb ? 'offline:webSpaceExplanation' : 'offline:nativeSpaceExplanation')}</Text>
          {temporary.length > 0 && (canClearTemporaryOfflineSafely()
            ? <Button label={t('offline:clearTemporary')} size="sm" variant="danger-outline"
                loading={clearing} onPress={() => { void handleClearTemporary(); }} />
            : <Text style={styles.cardMeta}>{t('offline:clearTemporaryUnsupported')}</Text>)}
          {clearNotice && <Text style={styles.cardMeta} accessibilityRole="alert">{t('offline:clearTemporaryIncomplete')}</Text>}
        </View>}

        <ScrollView testID="offline-category-filters" horizontal showsHorizontalScrollIndicator style={styles.filterScroll} contentContainerStyle={styles.filters}>
          {FILTERS.filter((item) => isWeb ? item.value !== 'game' : item.value !== 'open-tab').map((item) => (
            <Chip
              key={item.value}
              testID={`offline-filter-${item.value}`}
              style={styles.filterChip}
              label={filterLabels[item.labelKey]}
              selected={filter === item.value}
              onPress={() => setFilter(item.value)}
            />
          ))}
        </ScrollView>

        {items.length > 0 && <View style={styles.actions}>
          <Text style={styles.cardMeta}>{t('offline:sortWithinSections')}</Text>
          <Chip label={t('offline:sortRecent')} selected={sort === 'recent'} onPress={() => changeSort('recent')} />
          <Chip label={t('offline:sortSize')} selected={sort === 'size'} onPress={() => changeSort('size')} />
        </View>}
        {items.length > 0 || operations.length > 0 || titleQuery ? (
          <View style={styles.titleSearch}>
            <Feather name="search" size={18} color={colors.textMuted} />
            <TextInput
              ref={titleSearchInput}
              testID="offline-title-search"
              accessibilityLabel={t('offline:searchTitle')}
              placeholder={t('offline:searchTitle')}
              placeholderTextColor={colors.textMuted}
              style={styles.titleSearchInput}
              value={titleQuery}
              onChangeText={setTitleQuery}
              autoCorrect={false}
              maxLength={120}
              returnKeyType="search"
              {...(isWeb ? { role: 'searchbox' as const } : { accessibilityRole: 'search' as const })}
            />
            {titleQuery ? (
              <Button
                iconOnly
                variant="ghost"
                icon={<Feather name="x" size={18} color={colors.textMuted} />}
                label={t('offline:clearTitleSearch')}
                accessibilityLabel={t('offline:clearTitleSearch')}
                size="sm"
                onPress={() => {
                  restoreTitleSearchFocus.current = true;
                  setTitleQuery('');
                }}
              />
            ) : null}
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primaryDark} />
            <Text style={styles.cardMeta}>{t('offline:loading')}</Text>
          </View>
        ) : filtered.length === 0 && filteredOperations.length === 0 ? (
          <EmptyState
            density="full"
            icon="download-cloud"
            title={t(hasTitleQuery ? 'offline:searchEmptyTitle' : isFilteredEmpty ? 'offline:filteredEmptyTitle' : 'offline:emptyTitle')}
            description={t(hasTitleQuery ? 'offline:searchEmptyDescription' : isFilteredEmpty ? 'offline:filteredEmptyDescription' : 'offline:emptyDescription')}
            variant="empty"
            action={emptyCatalogActions[0]}
            secondaryAction={emptyCatalogActions[1]}
            moreActions={emptyCatalogActions.slice(2)}
          />
        ) : (
          <>
            {renderOperations()}
            {renderSection(t('offline:saved'), pinned)}
            {renderSection(t('offline:recent'), recent)}
          </>
        )}
      </ScrollView>
      <ActionListSheet
        visible={menuPackage != null}
        onClose={() => setPackageMenuOpen(false)}
        title={t('common:screenHeader.more')}
        actions={packageMenuActions}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.mutedBackground },
  content: {
    width: '100%',
    maxWidth: 840,
    paddingHorizontal: DESIGN_TOKENS.spacing.lg,
    paddingVertical: DESIGN_TOKENS.spacing.lg,
    paddingBottom: Platform.OS === 'web' ? DESIGN_TOKENS.spacing.xxxl : 120,
    gap: DESIGN_TOKENS.spacing.lg,
    ...Platform.select({
      web: { marginLeft: 'auto', marginRight: 'auto' },
    }),
  },
  header: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  subtitle: { color: colors.textMuted, fontSize: 14, marginTop: 4 },
  storageBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44,
    paddingHorizontal: 12, borderRadius: DESIGN_TOKENS.radii.pill,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  storageText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  filterScroll: { flexGrow: 0, flexShrink: 0 },
  filters: { alignItems: 'center', gap: DESIGN_TOKENS.spacing.sm, paddingRight: DESIGN_TOKENS.spacing.lg, paddingVertical: 2 },
  filterChip: { flexShrink: 0, alignSelf: 'center', minHeight: Platform.OS === 'android' ? 48 : 44, paddingVertical: 6 },
  titleSearch: {
    flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs, minHeight: 48,
    backgroundColor: colors.surface, borderRadius: DESIGN_TOKENS.radii.lg,
    borderWidth: 1, borderColor: colors.border, paddingHorizontal: DESIGN_TOKENS.spacing.sm,
  },
  titleSearchInput: { flex: 1, minWidth: 0, minHeight: 44, color: colors.text, fontSize: 16 },
  loading: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 12 },
  section: { gap: DESIGN_TOKENS.spacing.sm },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  card: {
    padding: 14, borderRadius: DESIGN_TOKENS.radii.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  cardMain: { flexDirection: 'row', gap: 12 },
  cardIcon: {
    width: 44, height: 44, borderRadius: DESIGN_TOKENS.radii.pill,
    backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center',
  },
  cardBody: { flex: 1, minWidth: 0, gap: 3 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  cardMeta: { color: colors.textMuted, fontSize: 12 },
  actions: { marginTop: 8 },
});

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана.
export function generateMetadata() {
  return routeMetadata({
    title: `${i18nT('offline:title')} | MeTravel`,
    description: i18nT('seoStatic:root.default.description'),
    canonical: '/offline',
    robots: 'noindex, nofollow',
    ogType: 'website',
  });
}
