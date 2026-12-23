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
import { getSavedTravelPhotoCount } from '@/services/offline/offlineCatalog';

type Filter = 'all' | 'open-tab' | OfflineContentType;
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
    summary,
    operations,
    isLoading,
    remove,
    setPinned,
    cancelOperation,
    retryOperation,
    clearOperation,
  } = useOfflineCatalog(userId);
  const [filter, setFilter] = useState<Filter>('all');
  const [packageMenuKey, setPackageMenuKey] = useState<string | null>(null);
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

  const operationKeys = useMemo(() => new Set(operations.map((item) => item.key)), [operations]);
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
  const pinned = filtered.filter((item) => item.pinned);
  const recent = filtered.filter((item) => !item.pinned);
  // Active operations are shown separately; they do not add another package to the count.
  const packageCount = searchedPackages.length;
  const packageBytes = filter === 'all' && !hasTitleQuery ? summary.bytes
    : searchedPackages.reduce((total, item) => total + Math.max(0, item.bytes), 0);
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


  const handleRemove = useCallback(async (item: OfflinePackageManifest) => {
    const confirmed = await confirmAction({
      title: t('offline:removeTitle'),
      message: t('offline:removeDescription'),
      confirmText: t('offline:remove'),
      cancelText: t('offline:cancel'),
    });
    if (confirmed) {
      if (item.type === 'map-region') await deleteMapRegionOffline(item.sourceId);
      else await remove(item.key);
    }
  }, [remove, t]);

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
                  {' · '}{formatFileSize(item.bytes)}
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
              {/*
                Готовый пакет, 320 / 360 / 390. Ряд карточки ≈ 188 px
                (320 − поля страницы 48 − поля карточки 28 − колонка иконки 56):
                три подписи и «⋯» не встают в одну строку, две короткие — встают.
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
                    label={t('common:screenHeader.more')}
                    accessibilityLabel={t('common:screenHeader.more')}
                    testID={`offline-more-${item.key}`}
                    icon={<Feather name="more-horizontal" size={18} color={colors.text} />}
                    onPress={() => setPackageMenuKey(item.key)}
                  />
                ) : null}
              </ButtonGroup>
            </View>
          </View>
        ))}
      </View>
    );
  };

  const renderOperations = () => {
    if (!filteredOperations.length) return null;
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('offline:downloads')}</Text>
        {filteredOperations.map((operation) => (
          <View key={operation.key} style={styles.card} testID={`offline-operation-${operation.key}`}>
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
                  ? operation.errorCode === 'OFFLINE_STORAGE_FULL'
                    ? t('offline:storageFull')
                    : t('offline:saveFailed')
                  : t('offline:progress', {
                    done: formatInteger(operation.done),
                    total: formatInteger(operation.total),
                  })}
              </Text>
              <ButtonGroup style={styles.actions}>
                {operation.status === 'failed' ? (
                  <Button
                    {...itemAction(t('offline:retry'), operation.title)}
                    variant="secondary"
                    onPress={() => {
                      void retryOperation(operation.key).catch(() => undefined);
                    }}
                  />
                ) : (
                  <Button
                    {...itemAction(t('offline:cancel'), operation.title)}
                    variant="ghost"
                    onPress={() => cancelOperation(operation.key)}
                  />
                )}
                {operation.status === 'failed' ? (
                  <Button
                    {...itemAction(t('offline:remove'), operation.title)}
                    variant="danger-outline"
                    onPress={() => clearOperation(operation.key)}
                  />
                ) : null}
              </ButtonGroup>
            </View>
          </View>
        ))}
      </View>
    );
  };

  const menuPackage = items.find((item) => item.key === packageMenuKey && item.status === 'ready') ?? null;
  const packageMenuActions: ActionListSheetItem[] = menuPackage ? [
    {
      key: 'pin',
      label: menuPackage.pinned ? t('offline:unpin') : t('offline:pin'),
      icon: 'bookmark',
      accessibilityLabel: `${menuPackage.pinned ? t('offline:unpin') : t('offline:pin')}: ${menuPackage.title}`,
      onPress: () => setPinned(menuPackage.key, !menuPackage.pinned),
      testID: `offline-menu-pin-${menuPackage.key}`,
    },
    {
      key: 'remove',
      label: t('offline:remove'),
      icon: 'trash-2',
      destructive: true,
      accessibilityLabel: `${t('offline:remove')}: ${menuPackage.title}`,
      onPress: () => { void handleRemove(menuPackage); },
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
                size: formatFileSize(packageBytes),
              })}
            </Text>
          </View>
          <View style={styles.storageBadge}>
            <Feather name="hard-drive" size={16} color={colors.textMuted} />
            <Text style={styles.storageText}>{t('offline:storage', { size: formatFileSize(summary.bytes) })}</Text>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {FILTERS.filter((item) => isWeb ? item.value !== 'game' : item.value !== 'open-tab').map((item) => (
            <Chip
              key={item.value}
              label={filterLabels[item.labelKey]}
              selected={filter === item.value}
              onPress={() => setFilter(item.value)}
            />
          ))}
        </ScrollView>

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
        onClose={() => setPackageMenuKey(null)}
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
  filters: { gap: DESIGN_TOKENS.spacing.sm, paddingRight: DESIGN_TOKENS.spacing.lg },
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
    flexDirection: 'row', gap: 12, padding: 14, borderRadius: DESIGN_TOKENS.radii.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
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
