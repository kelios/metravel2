// src/services/pdf-export/generators/v2/runtime/EnhancedPdfGeneratorBase.ts
// ✅ RUNTIME: Общая orchestration/runtime-логика для канонического EnhancedPdfGenerator v2

import type { BookSettings } from '@/types/bookSettings';
import type { TravelForBook } from '@/types/pdf-export';
import type { GalleryLayout, CaptionPosition } from '@/types/pdf-gallery';
import { buildTravelCanonicalUrl } from '@/utils/routePaths';
import { getThemeConfig, type PdfThemeName } from '../../../themes/PdfThemeConfig';
import { DEFAULT_FREE_PDF_THEME, isPremiumThemeName } from '../../../themes/themeTiers';
import { downgradeNonPremiumSettings } from '../../../premiumSettingsGate';
import type { ContentParser, ParsedContentBlock } from '../../../parsers/ContentParser';
import type { BlockRenderer } from '../../../renderers/BlockRenderer';
import type { PdfRichTextSection } from '../../../themes/headingLevels';
import type { TravelQuote } from '../../../quotes/travelQuotes';
import { pickRandomQuote } from '../../../quotes/travelQuotes';
import { CoverPageGenerator } from '../pages/CoverPageGenerator';
import { buildSafeImageUrl, escapeHtml as sharedEscapeHtml } from '../../../utils/htmlUtils';
import { annotateImageSizes, decodeImageSrcAttribute, extractUnsizedImageSources } from '../../../utils/descriptionImageSizes';
import { lookupDescriptionImageAspect, splitImageAspectTargets, type ImageAspectTarget } from '../../../utils/imageAspects';
import { formatDays as sharedFormatDays, getTravelLabel as sharedGetTravelLabel, getPhotoLabel as sharedGetPhotoLabel } from '../../../utils/pluralize';
import {
  buildGoogleMapsUrl as sharedBuildGoogleMapsUrl,
  buildRouteSvg as sharedBuildRouteSvg,
  buildTravelMeta as sharedBuildTravelMeta,
  calculateRouteDistanceFromPreview as sharedCalculateRouteDistanceFromPreview,
  sortTravels as sharedSortTravels,
} from './bookData';
import type { NormalizedLocation, TravelSectionMeta } from './types';

import {
  buildAtlasBasemap,
  buildAtlasEntries,
  renderAtlasPages as runtimeRenderAtlasPages,
} from './atlasPages';
import { assembleBookPages } from './pdfPageAssembly';
import { renderChecklistPageSection, renderTocPageSection } from './pdfSectionRenderers';
import {
  buildContainImageMarkup,
  buildGalleryCaption as sharedBuildGalleryCaption,
  getGalleryGapMm as sharedGetGalleryGapMm,
  getImageFilterStyle,
  renderPdfIcon as sharedRenderPdfIcon,
} from './pdfVisualHelpers';
import { renderTravelPhotoPageMarkup } from './travelPhotoPage';
import { renderTravelContentPageMarkup } from './travelContentPage';
import { buildPdfMapRuntimeData } from './pdfRuntimeMapData';
import {
  buildPdfHtmlDocument,
  buildPdfInlineGallerySection,
  buildPdfLocationCards,
  buildPdfRunningHeader,
  buildPdfSeparatorPage,
  buildPdfStatsMiniCard,
  buildPdfTravelContentRuntimeData,
} from './pdfRuntimeMarkup';
import { RuntimeFinalRenderer } from './renderers/FinalPageRenderer';
import type { RuntimeMapPortionContext } from './renderers/mapPortionContext';
import { RuntimeGalleryRenderer } from './renderers/GalleryPageRenderer';
import { RuntimeMapRenderer } from './renderers/MapPageRenderer';

type QrCodeModule = {
  toDataURL: (text: string, options: Record<string, unknown>) => Promise<string>;
  toString: (text: string, options: Record<string, unknown>) => Promise<string>;
};

/**
 * Базовый runtime для полной генерации PDF-книги.
 * Канонический public entrypoint живет в ../EnhancedPdfGenerator.ts.
 */
export class EnhancedPdfGeneratorBase {
  private parser: ContentParser | null = null;
  private blockRenderer: BlockRenderer | null = null;
  protected theme: ReturnType<typeof getThemeConfig>;
  private themeName: string;
  private selectedQuotes?: { cover?: TravelQuote; final?: TravelQuote };
  protected currentSettings?: BookSettings;
  protected workerImageEffects = false;
  private blockRendererWorkerTheme?: string;
  protected finalRenderer!: RuntimeFinalRenderer;
  protected galleryRenderer!: RuntimeGalleryRenderer;
  private mapRenderer!: RuntimeMapRenderer;

  private getGalleryOptions(): {
    layout: GalleryLayout;
    columns?: number;
    showCaptions: boolean;
    captionPosition: CaptionPosition;
    spacing: NonNullable<BookSettings['gallerySpacing']>;
  } {
    const settings = this.currentSettings;

    const layout = (settings?.galleryLayout || 'grid') as GalleryLayout;
    const spacing = (settings?.gallerySpacing || 'normal') as NonNullable<BookSettings['gallerySpacing']>;
    const showCaptions = settings?.showCaptions !== false;
    const captionPosition = (settings?.captionPosition || 'bottom') as CaptionPosition;
    const columns = typeof settings?.galleryColumns === 'number' ? settings.galleryColumns : undefined;

    return {
      layout,
      columns,
      showCaptions,
      captionPosition,
      spacing,
    };
  }

  private getGalleryPhotosPerPage(
    layout: GalleryLayout,
    totalPhotos: number,
    settings: BookSettings | undefined = this.currentSettings
  ): number {
    if (layout === 'slideshow') return 1;
    const configured = settings?.galleryPhotosPerPage;
    if (configured === 0) return totalPhotos;
    if (typeof configured === 'number' && configured > 0) {
      return Math.min(totalPhotos, Math.max(1, configured));
    }
    return totalPhotos;
  }

  private getGalleryGapMm(spacing: NonNullable<BookSettings['gallerySpacing']>): number {
    return sharedGetGalleryGapMm(spacing);
  }

  private buildGalleryCaption(
    index: number,
    position: CaptionPosition,
    typography: ReturnType<typeof getThemeConfig>['typography']
  ): { wrapperStart: string; wrapperEnd: string } {
    return sharedBuildGalleryCaption({
      index,
      position,
      typography,
      colors: this.theme.colors,
    });
  }

  constructor(themeName: PdfThemeName | string) {
    this.theme = getThemeConfig(themeName);
    this.themeName = themeName;
    this.initRenderers();
  }

  protected initRenderers(): void {
    const ctx = { theme: this.theme, settings: this.currentSettings, workerThemeId: this.workerImageEffects ? this.theme.name : undefined };
    this.finalRenderer = new RuntimeFinalRenderer(ctx);
    this.galleryRenderer = new RuntimeGalleryRenderer(ctx);
    this.mapRenderer = new RuntimeMapRenderer(ctx);
  }

  /**
   * Гейт премиум-темы: при !isPremium премиум-тема мягко даунгрейдится на free,
   * чтобы генерация не падала. UI и так не даёт выбрать премиум не-премиуму —
   * это страховка (#297). Перенастраивает theme/themeName на месте.
   */
  protected applyPremiumThemeGate(isPremium: boolean): void {
    if (isPremium) return;
    if (!isPremiumThemeName(this.themeName)) return;

    const requested = this.themeName;
    this.themeName = DEFAULT_FREE_PDF_THEME;
    this.theme = getThemeConfig(DEFAULT_FREE_PDF_THEME);
    console.warn(
      `[pdf-export] Премиум-тема "${requested}" недоступна без премиума — фолбэк на "${DEFAULT_FREE_PDF_THEME}"`
    );
  }

  /**
   * Генерирует HTML для PDF книги
   */
  async generate(
    travels: TravelForBook[],
    settings: BookSettings,
    options: { isPremium?: boolean } = {}
  ): Promise<string> {
    const isPremium = options.isPremium !== false;
    this.applyPremiumThemeGate(isPremium);

    // Авторитетный даунгрейд премиум-настроек на этапе генерации: UI-гейт может
    // быть обойдён (напр. suggestGalleryLayout авто-вернёт slideshow/collage).
    // downgradeNonPremiumSettings не мутирует входной settings (#298 / FE-8).
    const gatedSettings = downgradeNonPremiumSettings(settings, isPremium);

    await this.ensureParser();
    await this.ensureBlockRenderer();
    this.currentSettings = gatedSettings;
    this.initRenderers(); // reinit with updated settings

    const sortedTravels = await this.annotateDescriptionImageSizes(
      this.sortTravels(travels, gatedSettings.sortOrder)
    );
    if (!this.selectedQuotes) {
      const coverQuote = pickRandomQuote();
      const finalQuote = pickRandomQuote(coverQuote);
      this.selectedQuotes = { cover: coverQuote, final: finalQuote };
    }

    // Генерируем QR коды
    const qrCodes = await this.generateQRCodes(sortedTravels);

    // Пропорции фото галерей (манифест, без записи — замер): journal-раскладка
    // страниц «Фотогалерея» строит ряды от реальных aspect-ratio
    this.galleryRenderer.setImageAspects(await this.preloadGalleryImageAspects(sortedTravels));

    // Собираем метаданные для оглавления
    const meta = this.buildTravelMeta(sortedTravels, gatedSettings);

    // Обложка с улучшенным дизайном
    const coverQuote = this.selectedQuotes?.cover;
    const coverGenerator = new CoverPageGenerator(undefined, coverQuote);
    const coverPage = await coverGenerator.generate({
      travels: sortedTravels,
      settings: gatedSettings,
      theme: this.theme,
      pageNumber: 1,
    });
    const pages = await assembleBookPages({
      coverPage,
      meta,
      qrCodes,
      settings: gatedSettings,
      sortedTravels,
      renderTocPage: (tocMeta, pageNumber, totalCount, startIndex) =>
        this.renderTocPage(tocMeta, pageNumber, totalCount, startIndex),
      renderAtlasPages: (atlasMeta, startPageNumber) =>
        this.renderAtlasPages(atlasMeta, startPageNumber, gatedSettings),
      renderSeparatorPage: (travel, travelIndex, totalTravels) =>
        this.renderSeparatorPage(travel, travelIndex, totalTravels),
      renderTravelPhotoPage: (travel, pageNumber) => this.renderTravelPhotoPage(travel, pageNumber),
      renderTravelContentPage: (travel, qrCodeDataUrl, pageNumber) =>
        this.renderTravelContentPage(travel, qrCodeDataUrl, pageNumber),
      renderGalleryPages: (travel, startPageNumber) => this.renderGalleryPages(travel, startPageNumber),
      renderMapPage: (travel, locations, pageNumber) => this.renderMapPage(travel, locations, pageNumber),
      renderChecklistPage: (currentSettings, pageNumber) =>
        this.renderChecklistPage(currentSettings, pageNumber),
      renderFinalPage: (pageNumber, finalTravels) => this.renderFinalPage(pageNumber, finalTravels),
    });

    // Собираем HTML
    return this.buildHtmlDocument(pages, gatedSettings, isPremium);
  }

  /**
   * Строит inline-галерею для текстовой страницы (1-4 фото встраиваются компактно)
   * Для 5+ фото рекомендуется отдельная страница галереи
   */
  private buildInlineGallerySection(
    travel: TravelForBook,
    colors: ReturnType<typeof getThemeConfig>['colors'],
    typography: ReturnType<typeof getThemeConfig>['typography'],
    spacing: ReturnType<typeof getThemeConfig>['spacing']
  ): string {
    const { layout, columns: configuredColumns, showCaptions, captionPosition, spacing: gallerySpacing } =
      this.getGalleryOptions();
    return buildPdfInlineGallerySection({
      travel,
      theme: this.theme,
      colors,
      typography,
      spacing,
      layout,
      columns: configuredColumns,
      showCaptions,
      captionPosition,
      galleryGapMm: this.getGalleryGapMm(gallerySpacing),
      buildSafeImageUrl: (url) => this.buildSafeImageUrl(url),
      buildContainImage: (src, alt, height, opts) => this.buildContainImage(src, alt, height, opts),
      buildGalleryCaption: (index, position, currentTypography) =>
        this.buildGalleryCaption(index, position, currentTypography),
      renderPdfIcon: (name, color, sizePt) => this.renderPdfIcon(name, color, sizePt),
      getPhotoLabel: (count) => this.getPhotoLabel(count),
    });
  }

  /**
   * Рендерит оглавление
   */
  protected renderTocPage(
    meta: TravelSectionMeta[],
    pageNumber: number,
    totalCount: number,
    startIndex: number,
  ): string {
    return renderTocPageSection({
      meta,
      pageNumber,
      totalCount,
      startIndex,
      theme: this.theme,
      escapeHtml: (value) => this.escapeHtml(value),
      buildSafeImageUrl: (raw) => this.buildSafeImageUrl(raw),
      formatDays: (days) => {
        if (typeof days === 'number') {
          return this.formatDays(days);
        }
        if (typeof days === 'string') {
          const parsed = Number(days);
          return this.formatDays(Number.isFinite(parsed) ? parsed : undefined);
        }
        return this.formatDays(days);
      },
      getTravelLabel: (count) => this.getTravelLabel(count),
      getImageFilterStyle: () => this.getImageFilterStyle(),
    });
  }

  /**
   * Рендерит страницу с фото путешествия (поддерживает 3 layout'а)
   */
  protected renderTravelPhotoPage(travel: TravelForBook, pageNumber: number): string {
    return renderTravelPhotoPageMarkup({
      travel,
      pageNumber,
      theme: this.theme,
      layout: this.currentSettings?.photoPageLayout || 'full-bleed',
      buildSafeImageUrl: (url) => this.buildSafeImageUrl(url),
      escapeHtml: (value) => this.escapeHtml(value),
      formatDays: (days) => this.formatDays(days),
      buildContainImage: (src, alt, height, opts) => this.buildContainImage(src, alt, height, opts),
    });
  }

  /**
   * Рендерит страницу с контентом путешествия
   */
  protected renderTravelContentPage(
    travel: TravelForBook,
    qrCode: string,
    pageNumber: number
  ): string {
    const { colors, typography, spacing } = this.theme;
    const parser = this.getParserSync();
    const contentRuntimeData = buildPdfTravelContentRuntimeData({
      travel,
      includeGallery: this.currentSettings?.includeGallery,
      descriptionHtml: travel.description
        ? this.getBlockRendererSync().renderRichText(travel.description, 'description')
        : '',
      parseBlocks: (content) => parser.parse(content),
      buildInlineGallerySection: () => this.buildInlineGallerySection(travel, colors, typography, spacing),
      buildSafeImageUrl: (url) => this.buildSafeImageUrl(url),
    });

    return renderTravelContentPageMarkup({
      travel,
      pageNumber,
      theme: this.theme,
      qrCode,
      variant: 'runtime',
      descriptionHtml: contentRuntimeData.descriptionHtml,
      recommendationBlocks: contentRuntimeData.recommendationBlocks,
      plusBlocks: contentRuntimeData.plusBlocks,
      minusBlocks: contentRuntimeData.minusBlocks,
      renderBlocks: (blocks, section) => this.renderBlocks(blocks, section),
      renderPdfIcon: (name, color, size) => this.renderPdfIcon(name as any, color, size),
      escapeHtml: (value) => this.escapeHtml(value),
      headerHtml: this.buildRunningHeader(travel.name, pageNumber),
      statsHtml: this.buildStatsMiniCard(travel, colors, typography, spacing),
      inlineGalleryHtml: contentRuntimeData.inlineGalleryHtml,
      showInlineGallery: true,
      includeGallery: this.currentSettings?.includeGallery,
      hasGalleryMedia: contentRuntimeData.hasGalleryMedia,
    });
  }

  /**
   * Рендерит страницы галереи
   */
  renderGalleryPage(travel: TravelForBook, pageNumber: number): string {
    return this.renderGalleryPages(travel, pageNumber)[0] || '';
  }

  protected renderGalleryPages(travel: TravelForBook, startPageNumber: number): string[] {
    return this.galleryRenderer.renderPages(travel, startPageNumber);
  }

  /**
   * Рендерит страницу с картой
   */
  protected async renderMapPage(
    travel: TravelForBook,
    locations: NormalizedLocation[],
    pageNumber: number,
    portionContext?: RuntimeMapPortionContext
  ): Promise<string> {
    if (!locations.length) return '';
    const mapRuntimeData = await buildPdfMapRuntimeData({
      travel,
      locations,
      buildRouteSvg: (mapLocations, options) => sharedBuildRouteSvg(mapLocations, this.theme, { ...options, ...(portionContext ? { pointStart: portionContext.startIndex } : {}) }),
      calculateRouteDistanceFromPreview: (preview) => this.calculateRouteDistanceFromPreview(preview),
      generateLocationQRCodes: (mapLocations) => this.generateLocationQRCodes(mapLocations),
      buildLocationCards: (mapLocations, qrCodes) => this.buildLocationCards(mapLocations, qrCodes, portionContext),
      getLeafletRouteSnapshot: () => this.getLeafletRouteSnapshot(),
    });

    return this.mapRenderer.render({
      travelName: travel.name,
      snapshotDataUrl: mapRuntimeData.snapshotDataUrl,
      mapSvg: mapRuntimeData.mapSvg,
      locationCards: mapRuntimeData.locationCards,
      locationCount: locations.length,
      pageNumber,
      routeInfo: mapRuntimeData.routeInfo,
      routePreview: mapRuntimeData.routePreview,
    }, portionContext);
  }

  private calculateRouteDistanceFromPreview(preview: import('@/types/travelRoutes').ParsedRoutePreview): number {
    return sharedCalculateRouteDistanceFromPreview(preview);
  }

  /**
   * Рендерит страницы «Атласа путешествий»: глобальная карта со всеми точками книги
   * + указатель «точки → страницы».
   */
  private async renderAtlasPages(
    meta: TravelSectionMeta[],
    startPageNumber: number,
    settings: BookSettings,
  ): Promise<string[]> {
    // Подложка из тайлов — как у карты маршрута каждой поездки; без неё атлас остаётся на бумажном фоне.
    const basemap = await buildAtlasBasemap(buildAtlasEntries(meta));
    return runtimeRenderAtlasPages({
      meta,
      theme: this.theme,
      bookTitle: settings.title || 'MeTravel',
      startPageNumber,
      escapeHtml: (value) => this.escapeHtml(value),
      basemap,
    });
  }

  /**
   * Рендерит страницу чек-листов
   */
  protected renderChecklistPage(settings: BookSettings, pageNumber: number): string | null {
    return renderChecklistPageSection({
      settings,
      pageNumber,
      theme: this.theme,
      escapeHtml: (value) => this.escapeHtml(value),
      buildRunningHeader: (title, currentPage) => this.buildRunningHeader(title, currentPage),
    });
  }

  /**
   * Рендерит финальную страницу
   */
  private renderFinalPage(pageNumber: number, travels: TravelForBook[] = []): string {
    return this.finalRenderer.render(pageNumber, travels, this.selectedQuotes?.final);
  }

  /**
   * Собирает HTML документ
   */
  protected buildHtmlDocument(pages: string[], settings: BookSettings, isPremium: boolean): string {
    return buildPdfHtmlDocument({
      pages,
      settings,
      theme: this.theme,
      isPremium,
      escapeHtml: (value) => this.escapeHtml(value),
    });
  }

  /**
   * Компактная мини-карточка со статистикой путешествия (страна, год, дни, фото, локации)
   */
  protected buildStatsMiniCard(
    travel: TravelForBook,
    colors: ReturnType<typeof getThemeConfig>['colors'],
    typography: ReturnType<typeof getThemeConfig>['typography'],
    spacing: ReturnType<typeof getThemeConfig>['spacing']
  ): string {
    return buildPdfStatsMiniCard({
      travel,
      theme: this.theme,
      colors,
      typography,
      spacing,
      escapeHtml: (value) => this.escapeHtml(value),
      formatDays: (days) => this.formatDays(days),
      renderPdfIcon: (name, color, sizePt) => this.renderPdfIcon(name, color, sizePt),
    });
  }

  /**
   * Разделительная страница между путешествиями (при 3+ путешествиях в книге)
   */
  protected renderSeparatorPage(travel: TravelForBook, travelIndex: number, totalTravels: number): string {
    return buildPdfSeparatorPage({
      travel,
      travelIndex,
      totalTravels,
      theme: this.theme,
      thumbUrl: this.buildSafeImageUrl(travel.travel_image_thumb_url || travel.travel_image_url),
      formattedDays: this.formatDays(travel.number_days),
      escapeHtml: (value) => this.escapeHtml(value),
      getImageFilterStyle: () => this.getImageFilterStyle(),
    });
  }

  /**
   * Running header для контент-страниц (не для обложки, TOC, фото-страницы и финала)
   */
  protected buildRunningHeader(travelName: string, pageNumber: number): string {
    return buildPdfRunningHeader({
      travelName,
      pageNumber,
      theme: this.theme,
      escapeHtml: (value) => this.escapeHtml(value),
    });
  }

  // Вспомогательные методы

  private sortTravels(
    travels: TravelForBook[],
    sortOrder: BookSettings['sortOrder']
  ): TravelForBook[] {
    return sharedSortTravels(travels, sortOrder);
  }

  private async generateQRCodes(travels: TravelForBook[]): Promise<string[]> {
    const QRCode = await this.getQRCode();
    return Promise.all(
      travels.map((travel) => {
        // #3242: канонический адрес без слэша на конце — QR ведёт на статью без редиректа.
        const url = buildTravelCanonicalUrl(travel.slug, { encode: false }) ?? (travel.url || '');
        if (!url) return '';
        return this.renderQrCode(QRCode, url, 200);
      })
    );
  }

  /**
   * QR-код картинкой для `<img src>`. В браузере — PNG через canvas, как раньше.
   * В приложениях canvas нет, и `toDataURL` отклоняет промис: там тот же код
   * рисуется SVG-строкой (`toString`), которой DOM не нужен. Если не вышло ни
   * то ни другое, книга собирается без этого QR-кода.
   */
  private async renderQrCode(QRCode: QrCodeModule, url: string, width: number): Promise<string> {
    try {
      return await QRCode.toDataURL(url, { margin: 1, scale: 4, width });
    } catch {
      // Нет canvas — пробуем SVG.
    }
    try {
      const svg = await QRCode.toString(url, { type: 'svg', margin: 1, width });
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    } catch {
      return '';
    }
  }

  private buildTravelMeta(
    travels: TravelForBook[],
    settings: BookSettings
  ): TravelSectionMeta[] {
    return sharedBuildTravelMeta({
      travels,
      settings,
      getGalleryPhotosPerPage: (layout, totalPhotos, currentSettings) =>
        this.getGalleryPhotosPerPage(layout, totalPhotos, currentSettings),
    });
  }

  private async generateLocationQRCodes(locations: NormalizedLocation[]): Promise<string[]> {
    const QRCode = await this.getQRCode();
    return Promise.all(
      locations.map(async (location) => {
        const url = sharedBuildGoogleMapsUrl(location);
        if (!url) return '';
        return this.renderQrCode(QRCode, url, 120);
      })
    );
  }

  private buildLocationCards(locations: NormalizedLocation[], qrCodes: string[] = [], portionContext?: RuntimeMapPortionContext): string[] {
    return buildPdfLocationCards({
      locations,
      qrCodes,
      portionContext,
      theme: this.theme,
      showCoordinates: this.currentSettings?.showCoordinatesOnMapPage === true,
      escapeHtml: (value) => this.escapeHtml(value),
      getImageFilterStyle: () => this.getImageFilterStyle(),
    });
  }

  private formatDays(days?: number | null): string {
    return sharedFormatDays(days);
  }

  private getTravelLabel(count: number): string {
    return sharedGetTravelLabel(count);
  }

  private getPhotoLabel(count: number): string {
    return sharedGetPhotoLabel(count);
  }

  private renderPdfIcon(
    name: 'camera' | 'pen' | 'bulb' | 'warning' | 'sparkle' | 'globe' | 'calendar' | 'clock' | 'map-pin',
    color: string,
    sizePt: number
  ): string {
    return sharedRenderPdfIcon(name, color, sizePt);
  }

  private buildSafeImageUrl(url?: string | null): string | undefined {
    return buildSafeImageUrl(url);
  }

  /**
   * Замеряет aspect-ratio (width/height) браузерным Image по карте
   * «ключ → загружаемый URL». Не замеренные фото (таймаут/ошибка/SSR) в карту
   * не попадают — вызывающий код обязан иметь фолбэк.
   *
   * Сюда идут только кадры без пропорции в медиа-манифесте API (#2232,
   * `splitImageAspectTargets`). В приложениях глобального `Image` нет: такие
   * кадры остаются на фолбэке (галерея — contain с полями, фото описания —
   * раскладка из разметки), сеть ради замера не трогается.
   */
  private async measureImageAspects(targets: Map<string, string>): Promise<Map<string, number>> {
    const aspects = new Map<string, number>();
    if (typeof Image === 'undefined' || !targets.size) return aspects;
    // jsdom (Jest) не грузит изображения — onload/onerror не стреляют, ждать таймаут бессмысленно
    if (
      typeof process !== 'undefined' &&
      (process.env?.JEST_WORKER_ID !== undefined || process.env?.NODE_ENV === 'test')
    ) {
      return aspects;
    }

    await Promise.all(
      Array.from(targets).map(
        ([key, url]) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            const done = () => {
              clearTimeout(timer);
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                aspects.set(key, img.naturalWidth / img.naturalHeight);
              }
              resolve();
            };
            const timer = setTimeout(done, 8000);
            img.onload = done;
            img.onerror = () => {
              clearTimeout(timer);
              resolve();
            };
            img.decoding = 'async';
            img.src = url;
          })
      )
    );
    return aspects;
  }

  /**
   * Пропорции фото галерей: из медиа-манифеста (`gallery[].aspect`), без записи —
   * браузерный замер. Journal-раскладка строит ряды по ним, кадры без пропорции
   * падают на contain+blur letterbox-фолбэк.
   */
  private async preloadGalleryImageAspects(travels: TravelForBook[]): Promise<Map<string, number>> {
    const targets: ImageAspectTarget[] = [];
    for (const travel of travels) {
      for (const item of travel.gallery || []) {
        const raw = typeof item === 'string' ? item : item?.url;
        const safe = this.buildSafeImageUrl(raw);
        if (safe && safe.trim().length) {
          targets.push({ key: safe, url: safe, aspect: typeof item === 'string' ? null : item?.aspect });
        }
      }
    }
    const { known, toMeasure } = splitImageAspectTargets(targets);
    const measured = await this.measureImageAspects(toMeasure);
    return new Map([...known, ...measured]);
  }

  /**
   * Проставляет в описание реальные пропорции его картинок.
   *
   * Раскладка фото описания выбирается ориентацией кадров, а разметка редактора
   * её не несёт. На странице пропорции доезжают из web-конвейера (резерв +
   * правка после загрузки), книга же собирается из сырого описания — без них
   * портрет и ландшафт попадают в один слот, и книга расходится со страницей.
   * Источник — медиа-манифест (`descriptionImageAspects`, по ключу файла), без
   * записи — браузерный замер; не удалось — раскладка прежняя, книга собирается.
   */
  private async annotateDescriptionImageSizes(travels: TravelForBook[]): Promise<TravelForBook[]> {
    const targets: ImageAspectTarget[] = [];
    for (const travel of travels) {
      for (const src of extractUnsizedImageSources(travel.description)) {
        const safe = this.buildSafeImageUrl(decodeImageSrcAttribute(src));
        if (safe && safe.trim().length) {
          targets.push({ key: src, url: safe, aspect: lookupDescriptionImageAspect(travel.descriptionImageAspects, src) });
        }
      }
    }
    if (!targets.length) return travels;

    const { known, toMeasure } = splitImageAspectTargets(targets);
    const aspects = new Map([...known, ...(await this.measureImageAspects(toMeasure))]);
    if (!aspects.size) return travels;

    return travels.map((travel) =>
      travel.description
        ? { ...travel, description: annotateImageSizes(travel.description, aspects) }
        : travel
    );
  }

  private escapeHtml(value: string | null | undefined): string {
    return sharedEscapeHtml(value);
  }

  /**
   * Получает CSS-фильтр для изображений в зависимости от темы
   */
  private getImageFilterStyle(): string {
    return getImageFilterStyle(this.theme.imageFilter, this.workerImageEffects ? this.theme.name : undefined);
  }

  /**
   * Строит изображение с blur-backdrop для сохранения пропорций без обрезки.
   * Blur-слой (object-fit: cover) заполняет фон, основное фото (object-fit: contain) сохраняет пропорции.
   */
  private buildContainImage(
    src: string,
    alt: string,
    height: string,
    opts?: { onerrorBg?: string; extraStyle?: string }
  ): string {
    return buildContainImageMarkup({
      src,
      alt,
      height,
      background: opts?.onerrorBg || this.theme.colors.surfaceAlt,
      filterStyle: this.getImageFilterStyle(),
      extraStyle: opts?.extraStyle || '',
      backdropMode: 'solid',
    });
  }

  /**
   * Рендерит блоки контента
   */
  private renderBlocks(blocks: ParsedContentBlock[], section: PdfRichTextSection): string {
    return this.getBlockRendererSync().renderBlocks(blocks, section);
  }

  private getBlockRendererSync(): BlockRenderer {
    if (!this.blockRenderer) {
      throw new Error('BlockRenderer is not initialized');
    }
    return this.blockRenderer;
  }

  private getParserSync(): ContentParser {
    if (!this.parser) {
      throw new Error('ContentParser is not initialized');
    }
    return this.parser;
  }

  protected async ensureParser(): Promise<ContentParser> {
    if (this.parser) return this.parser;
    const mod = await import('../../../parsers/ContentParser');
    this.parser = new mod.ContentParser();
    return this.parser;
  }

  protected async ensureBlockRenderer(): Promise<BlockRenderer> {
    const workerTheme = this.workerImageEffects ? this.theme.name : undefined;
    if (this.blockRenderer && this.blockRendererWorkerTheme === workerTheme) return this.blockRenderer;
    const mod = await import('../../../renderers/BlockRenderer');
    this.blockRenderer = new mod.BlockRenderer(this.theme, workerTheme);
    this.blockRendererWorkerTheme = workerTheme;
    return this.blockRenderer;
  }

  private async getQRCode(): Promise<QrCodeModule> {
    const mod = await import('qrcode');
    const QRCode = (mod as any).default ?? mod;
    return QRCode as any;
  }

  private async getLeafletRouteSnapshot(): Promise<typeof import('@/utils/mapImageGenerator').generateLeafletRouteSnapshot> {
    const mod = await import('@/utils/mapImageGenerator');
    return mod.generateLeafletRouteSnapshot;
  }
}
