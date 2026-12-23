import isEqual from 'fast-deep-equal';
import type { TravelFormData, MarkerData } from '@/types/types';
import { syncCountriesFromMarkers, normalizeTravelId, stripMarkerCoverFallbacks } from '@/utils/travelFormUtils';
import { normalizeDraftPlaceholders, keepCurrentField, isLocalPreviewUrl } from '@/utils/travelFormNormalization';
import { findUnusedMarkerIndex, mergeSavedMarkersIntoLive } from '@/utils/travelMarkerSaveResponse';
import { readTravelModerationMetadata, resolveTravelPublicationStatus } from '@/utils/travelPublicationStatus';
import { mergeGalleryPreserveCurrentCaptions } from '@/utils/galleryEntryModel';

const SERVER_OWNED_SAVE_RESPONSE_FIELDS = new Set<keyof TravelFormData>([
  'id',
  'slug',
  'gallery',
  'coordsMeTravel',
  'travel_image_thumb_url',
  'travel_image_thumb_small_url',
  'thumbs200ForCollectionArr',
  'travelImageThumbUrlArr',
  'travelImageThumbUrArr',
  'travelImageAddress',
  'countryIds',
  'travelAddressIds',
  'travelAddressCity',
  'travelAddressCountry',
  'travelAddressAdress',
  'travelAddressCategory',
  'categoriesIds',
  'publish',
  'moderation',
  'publication_status', 'moderation_decision', 'moderation_decision_reason', 'moderation_decided_at',
]);
const LOCAL_EDITING_STATE_FIELDS = new Set<keyof TravelFormData>(['name', 'description', 'plus', 'minus', 'recommendation', 'youtube_link']);

const preserveFieldsEditedAfterDispatch = (
  savedData: TravelFormData,
  currentData: TravelFormData,
  sourceData?: TravelFormData,
): TravelFormData => {
  if (!sourceData) return savedData;

  const mergedData = { ...savedData };
  (Object.keys(currentData) as Array<keyof TravelFormData>).forEach((key) => {
    if (SERVER_OWNED_SAVE_RESPONSE_FIELDS.has(key)) return;
    if (isEqual(currentData[key], sourceData[key]) && !LOCAL_EDITING_STATE_FIELDS.has(key)) return;
    Reflect.set(mergedData, key, currentData[key]);
  });
  return mergedData;
};

const restoreSourcePreviewAfterCoverFallback = (
  markers: MarkerData[],
  liveMarkers: MarkerData[],
  sourceMarkers: MarkerData[],
  coverCandidates: Array<string | null | undefined>,
): MarkerData[] => {
  const coverUrls = new Set(
    coverCandidates
      .map((value) => (typeof value === 'string' ? value.trim() : ''))
      .filter(Boolean),
  );
  if (coverUrls.size === 0 || sourceMarkers.length === 0) return markers;

  const usedLiveIndexes = new Set<number>();
  const usedSourceIndexes = new Set<number>();
  return markers.map((marker) => {
    const liveIndex = findUnusedMarkerIndex(
      liveMarkers,
      usedLiveIndexes,
      marker,
    );
    if (liveIndex >= 0) usedLiveIndexes.add(liveIndex);
    const sourceIndex = findUnusedMarkerIndex(
      sourceMarkers,
      usedSourceIndexes,
      marker,
    );
    if (sourceIndex >= 0) usedSourceIndexes.add(sourceIndex);

    if (marker.image) return marker;
    const liveMarker = liveIndex >= 0 ? liveMarkers[liveIndex] : undefined;
    const liveImage = typeof liveMarker?.image === 'string'
      ? liveMarker.image.trim()
      : '';
    if (!coverUrls.has(liveImage)) return marker;

    const sourceImage = sourceIndex >= 0 ? sourceMarkers[sourceIndex].image : null;
    if (!isLocalPreviewUrl(sourceImage)) return marker;
    return { ...marker, image: sourceImage };
  });
};

/** Pure three-way merge. The hook remains the sole owner of IO, baselines, and async epochs. */
export function reconcileTravelSaveResponse(
  sourceData: TravelFormData | undefined,
  currentDataSnapshot: TravelFormData,
  savedData: TravelFormData,
  options?: { preserveEditingState?: boolean },
) {
  let normalizedSavedData = normalizeDraftPlaceholders({
    ...savedData, ...readTravelModerationMetadata(savedData),
    publication_status: savedData.publication_status !== undefined
      ? savedData.publication_status
      : resolveTravelPublicationStatus(savedData),
  });
  if (options?.preserveEditingState) {
    normalizedSavedData = preserveFieldsEditedAfterDispatch(
      normalizedSavedData,
      currentDataSnapshot,
      sourceData,
    );
  }
  const hadId = normalizeTravelId(currentDataSnapshot.id) != null;
  const hasId = normalizeTravelId(normalizedSavedData.id) != null;

  // If backend returns placeholders/empty strings for rich text fields, don't wipe user input.
  const kf = (key: keyof TravelFormData, mode: Parameters<typeof keepCurrentField>[3]) =>
    keepCurrentField(normalizedSavedData, currentDataSnapshot, key, mode);

  (['description', 'plus', 'minus', 'recommendation', 'youtube_link'] as const).forEach(k => {
    kf(k, 'emptyString');
    kf(k, 'nil');
  });
  kf('name', 'nil');
  kf('name', 'emptyString');
  kf('visitedDate', 'nil');
  kf('visitedDate', 'emptyString');

  // If backend returns empty arrays for filter fields, don't wipe user selections.
  (['categories', 'transports', 'complexity', 'companions', 'over_nights_stay', 'month'] as const).forEach(k => {
    kf(k, 'emptyArray');
  });

  // Preserve local preview images for cover/gallery while server hasn't produced permanent URLs yet.
  kf('travel_image_thumb_url', 'missingImageUrl');
  kf('travel_image_thumb_small_url', 'missingImageUrl');

  // If user explicitly deleted cover (set to null) but server returned old URL, keep null.
  if (currentDataSnapshot.travel_image_thumb_url == null && normalizedSavedData.travel_image_thumb_url != null) {
    normalizedSavedData.travel_image_thumb_url = null;
  }
  if (currentDataSnapshot.travel_image_thumb_small_url == null && normalizedSavedData.travel_image_thumb_small_url != null) {
    normalizedSavedData.travel_image_thumb_small_url = null;
  }

  kf('gallery', 'emptyArray');
  kf('gallery', 'nilArray');
  normalizedSavedData.gallery = mergeGalleryPreserveCurrentCaptions(
    normalizedSavedData.gallery,
    currentDataSnapshot.gallery,
    sourceData?.gallery,
  ) as TravelFormData['gallery'];

  const markersFromResponse = Array.isArray(normalizedSavedData.coordsMeTravel)
    ? (normalizedSavedData.coordsMeTravel as MarkerData[])
    : [];
  const currentMarkers = Array.isArray(currentDataSnapshot.coordsMeTravel)
    ? (currentDataSnapshot.coordsMeTravel as MarkerData[])
    : [];
  const sourceMarkers = Array.isArray(sourceData?.coordsMeTravel)
    ? (sourceData.coordsMeTravel as MarkerData[])
    : [];
  const markerCoverCandidates = [
    normalizedSavedData.travel_image_thumb_url ?? null,
    normalizedSavedData.travel_image_thumb_small_url ?? null,
  ];
  // Если бэкенд не вернул точки (например, черновик без coords в ответе), сохраняем локальные маркеры.
  const effectiveMarkersRaw = markersFromResponse.length > 0
    ? mergeSavedMarkersIntoLive(markersFromResponse, currentMarkers, sourceData ? sourceMarkers : undefined)
    : currentMarkers;
  const effectiveMarkers = restoreSourcePreviewAfterCoverFallback(
    stripMarkerCoverFallbacks(
      effectiveMarkersRaw as MarkerData[],
      markerCoverCandidates,
    ),
    currentMarkers,
    sourceMarkers,
    markerCoverCandidates,
  );
  const syncedCountries = syncCountriesFromMarkers(effectiveMarkers, normalizedSavedData.countries || []);

  const finalData = {
    ...normalizedSavedData,
    countries: syncedCountries,
    coordsMeTravel: effectiveMarkers,
  };
  const persistedBaselineData =
    sourceData && !isEqual({ ...currentDataSnapshot, ...readTravelModerationMetadata(currentDataSnapshot) }, { ...sourceData, ...readTravelModerationMetadata(sourceData) })
      ? { ...sourceData, ...readTravelModerationMetadata(finalData), publication_status: finalData.publication_status }
      : finalData;

  const shouldSkipFormReset =
    options?.preserveEditingState === true &&
    hadId &&
    hasId &&
    isEqual(finalData, currentDataSnapshot);

  return { finalData, persistedBaselineData, effectiveMarkers, markersFromResponse, shouldSkipFormReset };
}
