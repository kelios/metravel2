// components/travel/PointList.tsx
import React, { useCallback, useMemo } from 'react';
import {
  Platform,
  View,
} from 'react-native';
// ✅ УЛУЧШЕНИЕ: Импорт утилит для оптимизации изображений
import { optimizeImageUrl, buildVersionedImageUrl } from '@/utils/imageOptimization';
import { isBareMediaEndpointUrl } from '@/utils/mediaUrl';
import { getMediaPlaceholderData } from '@/utils/travelMediaVariants';
import type { TravelMediaImage } from '@/types/types';
import { globalFocusStyles } from '@/styles/globalFocus'; // ✅ ИСПРАВЛЕНИЕ: Импорт focus-стилей
import { useBreakpoints } from '@/hooks/useResponsive';
import {
  PointListExpandedContent,
  PointListPreview,
  PointListStatus,
  PointListToggleButton,
  PointListViewModeBar,
} from '@/components/travel/PointListChrome';
import PointListCardRenderer from '@/components/travel/PointListCardRenderer';
import { useThemedColors } from '@/hooks/useTheme'; // ✅ РЕДИЗАЙН: Темная тема
import { openExternalUrlInNewTab } from '@/utils/externalLinks';
import { usePointListAddPointModel } from '@/components/travel/hooks/usePointListAddPointModel';
import { createPointListItemModel } from '@/components/travel/hooks/createPointListItemModel';
import { usePointListCategoryDictionaryModel } from '@/components/travel/hooks/usePointListCategoryDictionaryModel';
import { localizeTravelPointCategoryLabel, travelPointDisplayCategoryNames, travelPointReferenceCategoryIds } from '@/utils/travelPointReferenceLabels';
import { usePointListDisplayModel } from '@/components/travel/hooks/usePointListDisplayModel';
import { usePointListSavedModel } from '@/components/travel/hooks/usePointListSavedModel';
import { usePointListExternalActionsModel } from '@/components/travel/hooks/usePointListExternalActionsModel';
import {
  usePointListResponsiveModel,
} from '@/components/travel/hooks/usePointListResponsiveModel';
import { createPointListStyles } from '@/components/travel/PointList.styles';
import { isPhoneLayout } from '@/utils/phoneLayout';
import { isSelectedTravelMapPoint, type TravelMapPointId } from '@/components/MapPage/Map/travelMapSelection';
import type { ActionChip } from '@/components/places/PlaceListCard.types';

type Point = {
  id: string;
  travelImageThumbUrl?: string;
  updated_at?: string;
  address: string;
  coord: string;
  categoryName?: string | { name?: string } | Array<string | { name?: string }>;
  category?: string | number;
  category_id?: string | number;
  categoryIds?: Array<string | number>;
  category_ids?: Array<string | number>;
  categories?: Array<string | number | Record<string, unknown>>;
  description?: string;
  articleUrl?: string;
  urlTravel?: string;
};

type PointListProps = {
  points: Point[];
  baseUrl?: string;
  /** Явный id статьи страницы: пишется в `tags.travelId` вместе с `baseUrl` (#1963). */
  baseTravelId?: string | number | null;
  travelName?: string;
  search?: {
    matches?: (address: string, rawCategoryLabel: string, visibleCategoryLabel: string) => boolean;
    render: (found: number, total: number) => React.ReactNode;
  };
  onPointCardPress?: (point: Point) => void;
  selectedPointId?: TravelMapPointId | null;
  /**
   * `media.address_images` из payload путешествия: словарь `id точки → манифест`
   * с `dominant_color`/`blurhash`. Нужен, чтобы поля letterbox под портретным
   * снимком заливались цветом кадра, а не оставались пустыми (#1208).
   */
  addressImages?: Record<string, TravelMediaImage> | null;
  /** Действия над точкой сверх навигации: пункты «⋯» карточки и кнопки строки (#4357). */
  getPointMenuActions?: (point: Point) => ActionChip[];
};

/* ---------------- helpers ---------------- */

// ✅ УЛУЧШЕНИЕ: Используем новые утилиты для оптимизации изображений
const getOptimizedImageUrl = (url?: string, updatedAt?: string) => {
  if (!url) return undefined;

  // У точки без картинки сериализатор отдаёт голый корень медиа-роута
  // (`https://metravel.by/address-image/`). Грузить его бессмысленно: ответ
  // всегда 404, а строка мешает показать штатный плейсхолдер сразу (#1182).
  if (isBareMediaEndpointUrl(url)) return undefined;

  // Создаем версионированный URL
  const versionedUrl = buildVersionedImageUrl(url, updatedAt);
  
  return optimizeImageUrl(versionedUrl, {
    width: 480,
    format: 'webp',
    quality: 60,
    fit: 'contain',
  }) || versionedUrl;
};

const parseCoord = (coordStr: string): { lat: number; lon: number } | null => {
  if (!coordStr) return null;
  const cleaned = coordStr.replace(/;/g, ',').replace(/\s+/g, '');
  const [latStr, lonStr] = cleaned.split(',').map((s) => s.trim());
  const lat = Number(latStr);
  const lon = Number(lonStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
};

const buildMapUrl = (coordStr: string) => {
  const p = parseCoord(coordStr);
  if (!p) return '';
  const { lat, lon } = p;
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
};

const buildAppleMapsUrl = (coordStr: string) => {
  const p = parseCoord(coordStr);
  if (!p) return '';
  const { lat, lon } = p;
  return `https://maps.apple.com/?q=${encodeURIComponent(`${lat},${lon}`)}`;
};

const buildOrganicMapsUrl = (coordStr: string) => {
  const p = parseCoord(coordStr);
  if (!p) return '';
  return `https://omaps.app/${p.lat},${p.lon}`;
};

const buildYandexMapsUrl = (coordStr: string) => {
  const p = parseCoord(coordStr);
  if (!p) return '';
  const { lat, lon } = p;
  return `https://yandex.ru/maps/?pt=${encodeURIComponent(`${lon},${lat}`)}&z=16&l=map`;
};

const buildOsmUrl = (coordStr: string) => {
  const p = parseCoord(coordStr);
  if (!p) return '';
  const { lat, lon } = p;
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(lat))}&mlon=${encodeURIComponent(String(lon))}#map=16/${encodeURIComponent(String(lat))}/${encodeURIComponent(String(lon))}`;
};const buildWazeUrl = (coordStr: string) => {
  const p = parseCoord(coordStr);
  if (!p) return '';
  return `https://waze.com/ul?ll=${p.lat},${p.lon}&navigate=yes`;
};

const buildYandexNaviUrl = (coordStr: string) => {
  const p = parseCoord(coordStr);
  if (!p) return '';
  return `https://yandex.ru/navi/?whatshere[point]=${p.lon},${p.lat}&whatshere[zoom]=16`;
};

const normalizeCategoryNameToString = (
  raw: Point['categoryName'] | null | undefined
): string => {
  if (Array.isArray(raw)) {
    return raw
      .map((v) => (typeof v === 'object' ? String((v as any)?.name ?? '') : String(v ?? '')))
      .map((v) => v.trim())
      .filter(Boolean)
      .join(', ');
  }
  if (raw && typeof raw === 'object') {
    return String((raw as any)?.name ?? '').trim();
  }
  return String(raw ?? '').trim();
};

const openExternal = async (url: string) => {
  if (!url) return;
  try {
    await openExternalUrlInNewTab(url, {
      onError: (error) => {
        if (__DEV__) {
          const { devWarn } = require('@/utils/logger');
          devWarn('Error opening URL:', error);
        }
      },
    });
  } catch (error) {
    if (__DEV__) {
      const { devWarn } = require('@/utils/logger');
      devWarn('Error opening URL:', error);
    }
  }
};

// ✅ РЕДИЗАЙН: Компонент удален - заменен на встроенные кнопки в карточке

/* ---------------- list ---------------- */

const PointList: React.FC<PointListProps> = ({
  points, baseUrl, baseTravelId, travelName, onPointCardPress, selectedPointId, addressImages, search,
  getPointMenuActions,
}) => {
  const colors = useThemedColors(); // ✅ РЕДИЗАЙН: Темная тема
  const safePoints = useMemo(() => (Array.isArray(points) ? points : []), [points]);
  const matches = search?.matches;
  // The deferred map section mounts after hydration. A zero-width first render
  // would briefly mount the desktop grid instead of the phone's card rail.
  const { width, isPhone, isLargePhone, isTablet } = useBreakpoints({ clientOnly: true });
  const isMobile = isPhoneLayout({ width, isPhone, isLargePhone });
  const isLargeDesktop = width >= 1440;
  const isWebGrid = Platform.OS === 'web' && !isMobile;
  const {
    hiddenPreviewCount,
    previewPoints,
    setShowList,
    setViewMode,
    shouldRenderNativeList,
    shouldRenderWebCardsMode,
    shouldRenderWebListMode,
    shouldShowPreview,
    shouldShowToggleTextCompact,
    shouldShowViewModeBar,
    showList,
    toggleLabel,
    viewMode,
  } = usePointListDisplayModel({
    isMobile,
    points: safePoints,
    selectedPointId,
  });

  // ✅ УЛУЧШЕНИЕ: Мемоизация стилей с динамическими цветами
  const styles = useMemo(() => createPointListStyles(colors), [colors]);

  const { numColumns, responsive } = usePointListResponsiveModel({
    isLargeDesktop,
    isMobile,
    isTablet,
    width,
  });

  const { locale, categoryIdToName, categoryNameToIds, siteCategoryDictionary } = usePointListCategoryDictionaryModel();
  // Legacy public points provide Russian category strings without stable IDs.
  // Reference dictionaries supply the exact ID separately from authored labels.
  const requiresSourceDictionary = locale !== 'ru' && safePoints.some((point) =>
    travelPointReferenceCategoryIds(point).length === 0 &&
    /[А-Яа-яЁё]/.test(normalizeCategoryNameToString(point.categoryName))
  );
  const { categoryNameToIds: sourceCategoryIds } = usePointListCategoryDictionaryModel(requiresSourceDictionary, 'ru');
  const displayCategoryNames = useMemo(
    () => travelPointDisplayCategoryNames(siteCategoryDictionary), [siteCategoryDictionary],
  );
  const getCategoryLabel = useCallback((point: Point, label = normalizeCategoryNameToString(point.categoryName)) => {
    return locale !== 'ru' ? localizeTravelPointCategoryLabel(
      label, sourceCategoryIds, displayCategoryNames, travelPointReferenceCategoryIds(point),
    ) : label;
  }, [displayCategoryNames, locale, sourceCategoryIds]);
  const matchingPoints = useMemo(
    () => matches ? safePoints.filter((point) => {
      const rawLabel = normalizeCategoryNameToString(point.categoryName);
      return matches(point.address, rawLabel, getCategoryLabel(point, rawLabel));
    }) : safePoints,
    [getCategoryLabel, matches, safePoints],
  );
  const { findSavedPoint, isPointSaved } = usePointListSavedModel();
  const { addingPointId, handleAddPoint } = usePointListAddPointModel({
    baseUrl,
    baseTravelId,
    categoryIdToName,
    categoryNameToIds,
    findSavedPoint,
    travelName,
  });
  const { onCopy, onOpenArticle, onOpenMap, onShare } = usePointListExternalActionsModel({
    baseUrl,
    buildMapUrl,
    openExternal,
  });

  const keyExtractor = useCallback((item: Point) => item.id, []);
  const renderItem = useCallback(
    ({ item }: { item: Point }) => {
      const itemModel = createPointListItemModel({
        addingPointId,
        baseUrl,
        buildAppleMapsUrl,
        buildOrganicMapsUrl,
        buildMapUrl,
        buildOsmUrl,
        buildWazeUrl,
        buildYandexMapsUrl,
        buildYandexNaviUrl,
        getCategoryLabel,
        getImageUrl: getOptimizedImageUrl,
        isSaved: isPointSaved(item.coord),
        item,
        onAddPoint: handleAddPoint,
        onCopy,
        onOpenArticle,
        onOpenMap,
        onPointCardPress,
        onShare,
        openExternal,
      });

      const placeholder = getMediaPlaceholderData(addressImages?.[String(item.id)]);

      return (
        <PointListCardRenderer
          colors={colors}
          isMobile={isMobile}
          isWebGrid={isWebGrid}
          item={item}
          itemModel={itemModel}
          menuActions={getPointMenuActions?.(item)}
          selected={isSelectedTravelMapPoint(item.id, selectedPointId)}
          numColumns={numColumns}
          onCopy={onCopy}
          onOpenMap={onOpenMap}
          onPointCardPress={onPointCardPress}
          onShare={onShare}
          placeholderBlurhash={placeholder.blurhash}
          placeholderColor={placeholder.dominantColor}
          relatedTravelUrl={baseUrl}
          responsive={responsive}
          styles={styles}
        />
      );
    },
    [
      addingPointId,
      addressImages,
      baseUrl,
      colors,
      getPointMenuActions,
      handleAddPoint,
      getCategoryLabel,
      isMobile,
      isPointSaved,
      isWebGrid,
      numColumns,
      onCopy,
      onOpenArticle,
      onOpenMap,
      onPointCardPress,
      onShare,
      responsive,
      selectedPointId,
      styles,
    ]
  );

  if (safePoints.length === 0) return null;

  return (
    <View style={styles.wrapper}>
      {/* #838: информационный status-блок избыточен на мобильном (web + native) —
          список по умолчанию раскрыт, тоггл и так объясняет действие. Оставляем
          пояснение только на десктопе, где есть место. */}
      {!isMobile && (
        <PointListStatus
          isInteractiveOpen={Boolean(onPointCardPress)}
          pointCount={safePoints.length}
          showList={showList}
          styles={styles}
          viewMode={viewMode}
        />
      )}

      <PointListToggleButton
        colors={colors}
        globalFocusStyle={globalFocusStyles.focusable}
        onPress={() => setShowList((p) => !p)}
        shouldShowToggleTextCompact={shouldShowToggleTextCompact}
        showList={showList}
        styles={styles}
        toggleLabel={toggleLabel}
      />

      {/* P2-5: Компактное превью первых 3 точек когда список свёрнут */}
      {shouldShowPreview && (
        <PointListPreview
          colors={colors}
          hiddenPreviewCount={hiddenPreviewCount}
          onPress={() => setShowList(true)}
          pointsCount={safePoints.length}
          previewPoints={previewPoints}
          styles={styles}
        />
      )}

      {shouldShowViewModeBar && (
        <PointListViewModeBar
          colors={colors}
          onSelect={setViewMode}
          styles={styles}
          viewMode={viewMode}
        />
      )}

      {showList && search?.render(matchingPoints.length, safePoints.length)}

      {showList && matchingPoints.length > 0 && (
        <PointListExpandedContent
          addingPointId={addingPointId}
          addressImages={addressImages}
          colors={colors}
          getCategoryLabel={getCategoryLabel}
          getImageUrl={getOptimizedImageUrl}
          getPointMenuActions={getPointMenuActions}
          handleAddPoint={handleAddPoint}
          isWebGrid={isWebGrid}
          keyExtractor={keyExtractor}
          numColumns={numColumns}
          onCopy={onCopy}
          onOpenMap={onOpenMap}
          onPointCardPress={onPointCardPress}
          onShare={onShare}
          renderItem={renderItem}
          safePoints={matchingPoints}
          sourcePoints={matches ? safePoints : undefined}
          selectedPointId={selectedPointId}
          shouldRenderNativeList={shouldRenderNativeList}
          shouldRenderWebCardsMode={shouldRenderWebCardsMode}
          shouldRenderWebListMode={shouldRenderWebListMode}
          styles={styles}
        />
      )}
    </View>
  );
};

export default React.memo(PointList);
