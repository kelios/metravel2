import { useMemo } from 'react';
import type { TravelFormData } from '@/types/types';
import { getModerationIssues, getPointsWithoutCategories, validateMarkers, type ModerationIssue } from '@/utils/formValidation';
import { hasSelection, isDurableGalleryItem, isDurableImageUrl } from '@/utils/travelReadiness';
import { getQualityScore } from '@/utils/travelWizardValidation';
import { translate as i18nT, translatePlural } from '@/i18n'
import { formatPhotos } from '@/utils/pluralize'
import {
  TRAVEL_META_DESCRIPTION_ANCHOR_ID,
  TRAVEL_META_DESCRIPTION_MAX_LENGTH,
  TRAVEL_WIZARD_PUBLISH_STEP,
} from '@/utils/travelFormUtils'
import {
  FULL_WIZARD_ISSUE_STEPS,
  NOTE_MAX_PHOTOS,
  NOTE_MIN_TEXT_LENGTH,
  getNoteModerationIssues,
  resolveTravelPublicationFormat,
} from '@/utils/travelNote'


type UnknownRecord = Record<string, unknown>;

type ChecklistItem = {
  key: string;
  label: string;
  detail?: string;
  benefit?: string;
  ok: boolean;
  required?: boolean;
};

const getLegacyArray = (data: UnknownRecord, key: string): unknown[] => {
  const value = data[key];
  return Array.isArray(value) ? value : [];
};

export const useTravelPublishChecklist = (formData: TravelFormData) => {
  // #2666: у заметки свой короткий чек-лист (рассказ, одна точка, название, фото) — так
  // модератор, открывший её в мастере, видит то же, что проверяет сервер.
  const isNote = resolveTravelPublicationFormat(formData) === 'note';
  const routePoints = useMemo(() => {
    const data = formData as unknown as UnknownRecord;
    const coords = getLegacyArray(data, 'coordsMeTravel');
    if (coords.length > 0) return coords;
    return getLegacyArray(data, 'markers');
  }, [formData]);

  const galleryItems = useMemo(() => {
    const gallery = (formData.gallery ?? []) as unknown[];
    return Array.isArray(gallery) ? gallery : [];
  }, [formData.gallery]);

  const validGalleryCount = useMemo(() => galleryItems.filter(isDurableGalleryItem).length, [galleryItems]);

  // Бэк отклоняет отправку на модерацию, если хотя бы у одной точки нет категории
  // (upsert_travel_service.py `_validate_coordinate_categories_for_moderation`).
  // Показываем это в чек-листе ДО нажатия кнопки, а не 400-й в ответе.
  const uncategorizedPointsCount = useMemo(
    () => getPointsWithoutCategories(routePoints).length,
    [routePoints],
  );

  const noteIssues = useMemo(
    () => (isNote ? getNoteModerationIssues(formData, FULL_WIZARD_ISSUE_STEPS) : []),
    [formData, isNote],
  );

  const requiredChecklist = useMemo<ChecklistItem[]>(() => {
    if (isNote) {
      const missing = new Set(noteIssues.map((issue) => issue.key));
      return [
        { key: 'description', label: i18nT('travel:components.travel.note.checklist.story'), detail: translatePlural('travel:components.travel.note.checklist.storyDetail', NOTE_MIN_TEXT_LENGTH, { value1: NOTE_MIN_TEXT_LENGTH }), ok: !missing.has('description'), required: true },
        { key: 'route', label: i18nT('travel:components.travel.note.checklist.place'), detail: i18nT('travel:components.travel.note.checklist.placeDetail'), ok: !missing.has('route') && !missing.has('countries'), required: true },
        { key: 'name', label: i18nT('errors:utils.formValidation.nazvanie_569bb861'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.minimum_3_simvola_6627ac3c'), ok: !missing.has('name'), required: true },
        { key: 'photos', label: i18nT('travel:components.travel.note.checklist.photos'), detail: i18nT('travel:components.travel.note.checklist.photosDetail', { value1: NOTE_MAX_PHOTOS }), ok: !missing.has('photos'), required: true },
      ];
    }
    const hasName = !!formData.name && formData.name.trim().length >= 3;
    const hasDescription = !!formData.description && formData.description.trim().length >= 50;
    const hasCountries = hasSelection(formData.countries);
    const hasCategories = hasSelection(formData.categories);
    const hasRoute = validateMarkers(routePoints) === null;
    const hasCover = isDurableImageUrl(formData.travel_image_thumb_small_url);
    const hasPhotos = hasCover || validGalleryCount > 0;

    return [
      { key: 'name', label: i18nT('travel:components.travel.useTravelPublishChecklist.nazvanie_marshruta_3f5fd620'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.minimum_3_simvola_6627ac3c'), ok: hasName, required: true },
      { key: 'description', label: i18nT('travel:components.travel.useTravelPublishChecklist.opisanie_marshruta_e77b9baa'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.minimum_50_simvolov_0da73d52'), ok: hasDescription, required: true },
      { key: 'route', label: i18nT('travel:components.travel.useTravelPublishChecklist.marshrut_na_karte_4463d1b9'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.minimum_1_tochka_shag_2_ee6b3e68'), ok: hasRoute, required: true },
      { key: 'pointCategories', label: i18nT('travel:components.travel.useTravelPublishChecklist.kategorii_u_tochek_marshruta_7b34e0a1'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.minimum_1_kategoriya_u_kazhdoy_tochki_shag_2_4c6d81f3'), ok: hasRoute && uncategorizedPointsCount === 0, required: true },
      { key: 'countries', label: i18nT('travel:components.travel.useTravelPublishChecklist.strany_marshruta_91145fda'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.minimum_1_strana_shag_2_ccfa6f24'), ok: hasCountries, required: true },
      { key: 'categories', label: i18nT('travel:components.travel.useTravelPublishChecklist.kategorii_marshruta_81500fea'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.minimum_1_kategoriya_shag_5_79d7518c'), ok: hasCategories, required: true },
      { key: 'photos', label: i18nT('travel:components.travel.useTravelPublishChecklist.foto_ili_oblozhka_5874111e'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.oblozhka_ili_1_foto_shag_3_7dd535ea'), ok: hasPhotos, required: true },
    ];
  }, [
    formData.categories,
    formData.countries,
    formData.description,
    formData.name,
    formData.travel_image_thumb_small_url,
    validGalleryCount,
    isNote,
    noteIssues,
    routePoints,
    uncategorizedPointsCount,
  ]);

  // #2885: SEO-описание есть и помещается в сниппет — пустое или длиннее бюджета считается «нет».
  const metaDescriptionLength = (formData.meta_description ?? '').trim().length;
  const hasMetaDescription = metaDescriptionLength > 0 && metaDescriptionLength <= TRAVEL_META_DESCRIPTION_MAX_LENGTH;

  const recommendedChecklist = useMemo<ChecklistItem[]>(() => {
    const hasPlus = !!formData.plus && formData.plus.trim().length >= 10;
    const hasMinus = !!formData.minus && formData.minus.trim().length >= 10;
    const hasRecommendation = !!formData.recommendation && formData.recommendation.trim().length >= 10;
    const hasVideo = !!formData.youtube_link && formData.youtube_link.trim().length > 0;
    const hasGallery3 = validGalleryCount >= 3;

    return [
      { key: 'plus', label: i18nT('travel:components.travel.useTravelPublishChecklist.plyusy_marshruta_b9d8d4b4'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.opishite_preimuschestva_shag_4_1567b1f1'), benefit: i18nT('travel:components.travel.useTravelPublishChecklist.povyshaet_doverie_chitateley_a07f4e63'), ok: hasPlus },
      { key: 'minus', label: i18nT('travel:components.travel.useTravelPublishChecklist.minusy_marshruta_f083b6fd'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.ukazhite_nedostatki_shag_4_dfc31708'), benefit: i18nT('travel:components.travel.useTravelPublishChecklist.pomogaet_prinyat_reshenie_171de921'), ok: hasMinus },
      { key: 'recommendation', label: i18nT('travel:components.travel.useTravelPublishChecklist.rekomendatsii_i_layfhaki_8f5cef9b'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.podelites_sovetami_shag_4_76eecab2'), benefit: i18nT('travel:components.travel.useTravelPublishChecklist.uvelichivaet_tsennost_marshruta_ee350669'), ok: hasRecommendation },
      { key: 'gallery3', label: i18nT('travel:components.travel.useTravelPublishChecklist.minimum_3_foto_v_galeree_7ea4c6df'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.seychas_value1_foto_shag_3_9d2ca97a', { value1: formatPhotos(validGalleryCount) }), benefit: i18nT('travel:components.travel.useTravelPublishChecklist.marshruty_s_foto_poluchayut_bolshe_prosmotro_d11e6185'), ok: hasGallery3 },
      { key: 'video', label: i18nT('travel:components.travel.useTravelPublishChecklist.video_o_puteshestvii_7045907e'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.youtube_ssylka_shag_3_01055795'), benefit: i18nT('travel:components.travel.useTravelPublishChecklist.video_povyshaet_vovlechennost_7ca45a3f'), ok: hasVideo },
      { key: 'meta_description', label: i18nT('travel:components.travel.useTravelPublishChecklist.seoDescription'), detail: i18nT('travel:components.travel.useTravelPublishChecklist.seoDescriptionDetail', { value1: TRAVEL_META_DESCRIPTION_MAX_LENGTH, value2: TRAVEL_WIZARD_PUBLISH_STEP }), benefit: i18nT('travel:components.travel.useTravelPublishChecklist.seoDescriptionBenefit'), ok: hasMetaDescription },
    ];
  }, [formData.plus, formData.minus, formData.recommendation, formData.youtube_link, validGalleryCount, hasMetaDescription]);

  const checklist = useMemo<ChecklistItem[]>(() => {
    if (isNote) return requiredChecklist;
    const hasName = !!formData.name && formData.name.trim().length > 0;
    const hasDescription = !!formData.description && formData.description.trim().length > 0;
    const hasCountries = hasSelection(formData.countries);
    const hasCategories = hasSelection(formData.categories);
    const hasRoute = validateMarkers(routePoints) === null;
    const hasCover = isDurableImageUrl(formData.travel_image_thumb_small_url);
    const hasPhotos = hasCover || validGalleryCount > 0;

    return [
      { key: 'name', label: i18nT('travel:components.travel.useTravelPublishChecklist.nazvanie_marshruta_ne_menee_3_simvolov_10548c4e'), ok: hasName },
      { key: 'description', label: i18nT('travel:components.travel.useTravelPublishChecklist.opisanie_dlya_kogo_marshrut_i_chego_ozhidat__db49628e'), ok: hasDescription },
      { key: 'countries', label: i18nT('travel:components.travel.useTravelPublishChecklist.strany_marshruta_minimum_odna_vybirayutsya_n_b5e6a718'), ok: hasCountries },
      { key: 'categories', label: i18nT('travel:components.travel.useTravelPublishChecklist.kategorii_marshruta_minimum_odna_vybirayutsy_7333f07f'), ok: hasCategories },
      { key: 'route', label: i18nT('travel:components.travel.useTravelPublishChecklist.marshrut_na_karte_minimum_odna_tochka_na_sha_ce6389ab'), ok: hasRoute },
      { key: 'pointCategories', label: i18nT('travel:components.travel.useTravelPublishChecklist.u_kazhdoy_tochki_marshruta_zadana_kategoriya_2fa5b6c9'), ok: hasRoute && uncategorizedPointsCount === 0 },
      { key: 'photos', label: i18nT('travel:components.travel.useTravelPublishChecklist.foto_ili_oblozhka_marshruta_rekomenduem_gori_cdfe3c6c'), ok: hasPhotos },
    ];
  }, [
    formData.categories,
    formData.countries,
    formData.description,
    formData.name,
    formData.travel_image_thumb_small_url,
    validGalleryCount,
    isNote,
    requiredChecklist,
    routePoints,
    uncategorizedPointsCount,
  ]);

  const moderationIssues = useMemo(() => {
    if (isNote) return noteIssues;
    return getModerationIssues({
      name: formData.name ?? '',
      description: formData.description ?? '',
      countries: formData.countries ?? [],
      categories: formData.categories ?? [],
      coordsMeTravel: routePoints,
      gallery: galleryItems,
      travel_image_thumb_small_url: formData.travel_image_thumb_small_url ?? null,
    });
  }, [
    formData.categories,
    formData.countries,
    formData.description,
    formData.name,
    formData.travel_image_thumb_small_url,
    galleryItems,
    isNote,
    noteIssues,
    routePoints,
  ]);

  const moderationIssuesByKey = useMemo(() => {
    const map = new Map<string, ModerationIssue>();
    moderationIssues.forEach((issue) => map.set(issue.key, issue));
    // #2885: пункт «SEO-описание» кликабелен и ведёт к полю на шаге публикации; в
    // `moderationIssues` он не входит — отправку на модерацию не блокирует.
    if (!hasMetaDescription) {
      map.set('meta_description', {
        key: 'meta_description',
        label: i18nT('travel:components.travel.useTravelPublishChecklist.seoDescription'),
        targetStep: TRAVEL_WIZARD_PUBLISH_STEP,
        anchorId: TRAVEL_META_DESCRIPTION_ANCHOR_ID,
      });
    }
    return map;
  }, [hasMetaDescription, moderationIssues]);

  const qualityScore = useMemo(() => getQualityScore(formData), [formData]);

  return {
    routePoints,
    galleryItems,
    requiredChecklist,
    recommendedChecklist,
    checklist,
    moderationIssues,
    moderationIssuesByKey,
    qualityScore,
  };
};
