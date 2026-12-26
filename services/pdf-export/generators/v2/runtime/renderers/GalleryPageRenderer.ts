import type { TravelForBook } from '@/types/pdf-export'
import type { GalleryLayout } from '@/types/pdf-gallery'
import {pickBestRowPartition} from './justifiedGalleryPartition'
import {fitPolaroidImageHeightMm, polaroidCaptionBlockMm} from './polaroidPrintFit'
import {
  gridCaptionTextMm,
  legacyCaptionGridFits,
  splitReadableCaptionPages,
  type ReadableCaptionLayout,
} from './captionGridFit'
import {resolveGalleryLayoutPolicy} from '../galleryLayoutPolicy'
import { calculateOptimalColumns } from '@/types/pdf-gallery'
import { escapeHtml, type RuntimeRenderContext, buildRunningHeader, getImageFilterStyle } from './renderHelpers'
import { buildSafeImageUrl } from '../../../../utils/htmlUtils'
import { translate as i18nT } from '@/i18n'
import { formatPhotos } from '@/utils/pluralize'


interface GalleryPagePhoto {
  url: string
  caption?: string
  // width / height; замеряется в браузере до генерации (EnhancedPdfGeneratorBase),
  // measured=false → пропорция неизвестна, фото рендерится через contain+blur letterbox
  aspect: number
  measured: boolean
}


const FALLBACK_ASPECT = 4 / 3
const PAGE_WIDTH_MM = 210
// Блок подписи под фото: текст (2 строки 7.5pt) + отступ до фото
const CAPTION_BLOCK_MM = 8
const CAPTION_GAP_MM = 1.6
const MIN_POLAROID_IMAGE_MM = 24

type GalleryPagePlan = {
  photos: GalleryPagePhoto[]
  fullCaptions: boolean
  readableLayout?: ReadableCaptionLayout<GalleryPagePhoto>
  polaroidColumnsOverride?: number
}

export interface RuntimeGalleryPortionContext {
  startIndex: number
  totalPhotos: number
  captionPolicy: 'inline' | 'detached'
}

export class RuntimeGalleryRenderer {
  private imageAspects: Map<string, number> = new Map()
  private portionContext?: RuntimeGalleryPortionContext

  constructor(private ctx: RuntimeRenderContext) {}

  setImageAspects(aspects: Map<string, number>): void {
    this.imageAspects = aspects
  }

  renderPages(travel: TravelForBook, startPageNumber: number, portionContext?: RuntimeGalleryPortionContext): string[] {
    this.portionContext = portionContext
    const { colors, spacing } = this.ctx.theme
    const photos: GalleryPagePhoto[] = (travel.gallery || [])
      .map((item): GalleryPagePhoto | null => {
        const raw = typeof item === 'string' ? item : item?.url
        const url = buildSafeImageUrl(raw)
        if (!url || !url.trim().length) return null
        const rawCaption = typeof item === 'string' ? undefined : item?.caption
        const caption = typeof rawCaption === 'string' && rawCaption.trim()
          ? portionContext ? rawCaption : rawCaption.trim() : undefined
        const measuredAspect = this.imageAspects.get(url)
        const hasAspect = typeof measuredAspect === 'number' && Number.isFinite(measuredAspect) && measuredAspect > 0
        return {
          url,
          caption,
          aspect: hasAspect ? Math.min(3.2, Math.max(0.3, measuredAspect)) : FALLBACK_ASPECT,
          measured: hasAspect,
        }
      })
      .filter((p): p is GalleryPagePhoto => !!p)

    if (!photos.length) return []

    const {layout,columns:configuredColumns,showCaptions,gapMm,photosPerPage}=
      resolveGalleryLayoutPolicy(this.ctx.settings,portionContext
        ?{mode:'portion',totalPhotos:photos.length,captionPolicy:portionContext.captionPolicy}
        :{mode:'page',totalPhotos:photos.length})
    const twoPerPageLayout = this.ctx.settings?.galleryTwoPerPageLayout || 'vertical'
    const pagePaddingMm = this.parseMm(spacing.pagePadding, 25)
    const runningHeaderMm = 14
    // Реальная высота печатной страницы: 297mm − 12mm нижняя полоса под нативный
    // номер страницы (@page @bottom-center, #299). Бюджет контента считаем именно
    // от неё, вычитая отступы, running-header и высокий заголовок «Фотогалерея» на
    // первой странице. Иначе сетка фото получает завышенный бюджет и нижний ряд
    // срезается через overflow:hidden (#300).
    const printablePageHeightMm = 285
    const galleryHeaderMm = 16
    const safetyMm = 4
    const availableContentHeightMm = Math.max(
      150,
      printablePageHeightMm - pagePaddingMm * 2 - runningHeaderMm - galleryHeaderMm - safetyMm
    )
    const contentWidthMm = Math.max(100, PAGE_WIDTH_MM - pagePaddingMm * 2)

    const plans = this.planCaptionAwarePages({
      photos,
      layout,
      showCaptions,
      photosPerPage,
      contentWidthMm,
      contentHeightMm: availableContentHeightMm,
      gapMm,
      configuredColumns,
      twoPerPageLayout,
    })
    const totalPhotos = portionContext?.totalPhotos ?? photos.length
    const useFramedGrid = layout === 'collage' || layout === 'polaroid'

    let photoCursor = portionContext?.startIndex ?? 0
    return plans.map((plan, pageIndex) => {
      const pagePhotos = plan.photos
      const pageNumber = startPageNumber + pageIndex
      const isFirstGalleryPage = pageIndex === 0 && (portionContext?.startIndex ?? 0) === 0

      const globalStartIndex = photoCursor
      photoCursor += pagePhotos.length
      const rangeStart = globalStartIndex + 1
      const rangeEnd = Math.min(globalStartIndex + pagePhotos.length, totalPhotos)

      const galleryHeaderHtml = isFirstGalleryPage ? `
        <div style="
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 2mm;
        ">
          <span style="
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 28px;
            height: 28px;
            border-radius: 10px;
            background: ${colors.accentSoft};
            flex-shrink: 0;
          ">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="${colors.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>
            </svg>
          </span>
          <span style="
            font-size: 13pt;
            font-weight: 700;
            color: ${colors.text};
            font-family: ${this.ctx.theme.typography.headingFont};
            text-transform: uppercase;
            letter-spacing: 0.12em;
          ">${i18nT("export:services.pdf_export.generators.v2.runtime.renderers.GalleryPageRenderer.div_style_display_flex_align_items_center_ga_5dd34671.text01")}</span>
          <span style="
            display: inline-flex;
            align-items: center;
            padding: 3px 9px;
            border-radius: 999px;
            background: ${colors.accentSoft};
            color: ${colors.accentStrong};
            font-size: 8pt;
            font-weight: 700;
            font-family: ${this.ctx.theme.typography.bodyFont};
          ">${formatPhotos(totalPhotos)}</span>
        </div>
        <div style="
          height: 3px;
          background: linear-gradient(to right, ${colors.accent}, transparent);
          margin-bottom: 4mm;
          border-radius: 2px;
        "></div>
      ` : ''

      const continuationHeaderHtml = !isFirstGalleryPage ? `
        <div style="
          display: flex;
          justify-content: flex-end;
          margin-bottom: 3mm;
        ">
          <span style="
            display: inline-flex;
            align-items: center;
            padding: 3px 9px;
            border-radius: 999px;
            background: ${colors.accentSoft};
            color: ${colors.accentStrong};
            font-size: 8pt;
            font-weight: 700;
            font-family: ${this.ctx.theme.typography.bodyFont};
          ">${i18nT("export:services.pdf_export.generators.v2.runtime.renderers.GalleryPageRenderer.div_style_display_flex_justify_content_flex__7df416fd.text01", { value4: rangeStart, value5: rangeEnd, value6: totalPhotos })}</span>
        </div>
      ` : ''

      const bodyHtml = useFramedGrid
        ? this.renderFramedGridBody({
            pagePhotos,
            layout,
            configuredColumns,
            twoPerPageLayout,
            photosPerPage,
            gapMm,
            availableContentHeightMm,
            contentWidthMm,
            globalStartIndex,
            showCaptions,
            polaroidColumnsOverride: plan.polaroidColumnsOverride,
          })
        : this.renderJustifiedBody({
            pagePhotos,
            contentWidthMm,
            contentHeightMm: availableContentHeightMm,
            gapMm,
            globalStartIndex,
            showCaptions,
            fullCaptions: plan.fullCaptions,
            readableLayout: plan.readableLayout,
          })

      return `
      <section class="pdf-page gallery-page" style="padding: ${spacing.pagePadding}; height: 285mm; overflow: hidden; page-break-inside: avoid; break-inside: avoid;">
        ${buildRunningHeader(this.ctx, travel.name, pageNumber)}
        ${galleryHeaderHtml}
        ${continuationHeaderHtml}
        ${bodyHtml}
      </section>
    `
    })
  }

  renderSinglePage(travel: TravelForBook, pageNumber: number): string {
    return this.renderPages(travel, pageNumber)[0] || ''
  }

  /**
   * Journal-раскладка: фото страницы раскладываются по рядам с сохранением
   * собственных пропорций каждого снимка — ряд всегда заполняет ширину страницы,
   * перебором выбирается разбиение с максимальным покрытием площади страницы.
   * Бокс каждого фото совпадает с его aspect-ratio, поэтому серых letterbox-полей нет.
   */
  private renderJustifiedBody(params: {
    pagePhotos: GalleryPagePhoto[]
    contentWidthMm: number
    contentHeightMm: number
    gapMm: number
    globalStartIndex: number
    showCaptions: boolean
    fullCaptions?: boolean
    readableLayout?: ReadableCaptionLayout<GalleryPagePhoto>
  }): string {
    const { pagePhotos, contentWidthMm, contentHeightMm, gapMm, globalStartIndex, showCaptions, fullCaptions, readableLayout } = params
    if (fullCaptions && !readableLayout) throw new Error('PDF_GALLERY_CAPTION_PLAN_MISSING')
    const { rows, rowHeights } = readableLayout ?? pickBestRowPartition(
      pagePhotos,
      contentWidthMm,
      contentHeightMm,
      gapMm,
      showCaptions,
      CAPTION_BLOCK_MM
    )

    let photoOffset = 0
    const rowsHtml = rows
      .map((row, rowIndex) => {
        const rowHeightMm = rowHeights[rowIndex]
        const items = row
          .map((photo) => {
            const globalIndex = globalStartIndex + photoOffset
            photoOffset += 1
            return this.renderJustifiedPhoto(photo, photo.aspect * rowHeightMm, rowHeightMm, globalIndex, showCaptions, fullCaptions,
              readableLayout?.fullWidthCaption ? contentWidthMm : undefined)
          })
          .join('')
        const marginBottom = rowIndex === rows.length - 1 ? 0 : gapMm
        return `
          <div class="gallery-justified-row" style="
            display: flex;
            justify-content: center;
            align-items: flex-start;
            gap: ${gapMm}mm;
            margin-bottom: ${marginBottom}mm;
          ">${items}</div>`
      })
      .join('')

    // Вертикальное центрирование в бюджете контента: страница с малым числом фото
    // выглядит сбалансированно, а не прижатой к шапке. Высота контейнера равна
    // рассчитанному бюджету, поэтому за пределы печатной страницы он не выходит.
    return `
      <div style="
        width: 100%;
        height: ${contentHeightMm}mm;
        display: flex;
        flex-direction: column;
        justify-content: center;
      ">${rowsHtml}</div>`
  }

  private renderJustifiedPhoto(
    photo: GalleryPagePhoto,
    widthMm: number,
    heightMm: number,
    globalIndex: number,
    showCaptions: boolean,
    fullCaptions?: boolean,
    fullCaptionWidthMm?: number,
  ): string {
    const { colors } = this.ctx.theme
    const borderRadiusValue = this.increaseBorderRadius(this.ctx.theme.blocks.borderRadius, 2)
    const caption = showCaptions ? photo.caption : undefined
    const fullCaptionHtml = caption && fullCaptions && !this.portionContext ? `
        <figcaption class="gallery-caption-full" style="
          min-height: ${gridCaptionTextMm(caption, fullCaptionWidthMm ?? widthMm).toFixed(2)}mm;
          margin-top: ${CAPTION_GAP_MM}mm;
          overflow: visible;
          overflow-wrap: anywhere;
          white-space: normal;
          font-size: 7.5pt;
          line-height: 1.3;
          text-align: center;
          color: ${colors.textSecondary || '#666'};
          font-family: ${this.ctx.theme.typography.bodyFont};
        ">${escapeHtml(caption)}</figcaption>` : ''
    const captionHtml = fullCaptionHtml || (caption
      ? this.portionContext ? this.renderCompleteCaption(caption, globalIndex) : `
        <figcaption style="
          height: ${CAPTION_BLOCK_MM - CAPTION_GAP_MM}mm;
          margin-top: ${CAPTION_GAP_MM}mm;
          overflow: hidden;
          font-size: 7.5pt;
          line-height: 1.3;
          text-align: center;
          color: ${colors.textSecondary || '#666'};
          font-family: ${this.ctx.theme.typography.bodyFont};
        ">${escapeHtml(caption)}</figcaption>`
      : '')

    return `
      <figure class="gallery-photo-frame" style="margin: 0; width: ${(fullCaptionWidthMm ?? widthMm).toFixed(2)}mm; flex: 0 0 auto; min-width: 0;${this.portionContext ? ' position: relative;' : ''}">${this.portionContext && this.ctx.settings?.captionPosition === 'top' ? `\n        ${captionHtml}` : ''}
        <div style="
          position: relative;
          width: ${fullCaptionWidthMm === undefined ? '100%' : `${widthMm.toFixed(2)}mm; margin: 0 auto`};
          height: ${heightMm.toFixed(2)}mm;
          border-radius: ${borderRadiusValue};
          overflow: hidden;
          box-shadow: ${this.ctx.theme.blocks.shadow};
          background: ${colors.surfaceAlt};
        ">
          <img src="${escapeHtml(photo.url)}" alt=""
            loading="eager" decoding="sync" aria-hidden="true"
            style="
              position: absolute;
              top: 0; left: 0;
              width: 100%;
              height: 100%;
              object-fit: cover;
              display: block;
              filter: blur(28px) brightness(0.55) saturate(0.4);
              transform: scale(1.2);
              ${getImageFilterStyle(this.ctx)}
            "
            onerror="this.style.display='none';" />
          <img src="${escapeHtml(photo.url)}" alt="${escapeHtml(caption || i18nT('export:services.pdfExport.runtime.gallery.photoAlt', { value1: globalIndex + 1 }))}"
            loading="eager" decoding="sync"
            style="
              position: relative;
              width: 100%;
              height: 100%;
              object-fit: contain;
              display: block;
              z-index: 1;
              ${getImageFilterStyle(this.ctx)}
            "
            onerror="this.style.display='none'; this.parentElement.style.background='${colors.surfaceAlt}';" />
          <span style="
            position: absolute;
            bottom: 6px;
            right: 6px;
            background: rgba(0,0,0,0.5);
            color: white;
            font-size: 7pt;
            padding: 2px 6px;
            border-radius: 4px;
            font-weight: 600;
            z-index: 1;
          ">${globalIndex + 1}</span>
        </div>
        ${this.portionContext && this.ctx.settings?.captionPosition === 'top' ? '' : captionHtml}
      </figure>`
  }

  private renderCompleteCaption(caption: string, globalIndex: number, authored = true): string {
    const { colors, typography } = this.ctx.theme
    const overlay = this.ctx.settings?.captionPosition === 'overlay'
    return `<figcaption class="${authored ? 'book-gallery-caption' : 'book-gallery-photo-label'}" data-photo-ordinal="${globalIndex + 1}" style="
      height: auto; overflow: visible; overflow-wrap: anywhere; white-space: pre-wrap;
      font-size: 8pt; line-height: 1.3; text-align: center;
      color: ${colors.textSecondary}; font-family: ${typography.bodyFont};
      ${overlay ? `position: absolute; bottom: 0; left: 0; width: 100%; box-sizing: border-box; padding: 2mm; background: ${colors.surface}; z-index: 2;` : 'margin: 1.6mm 0 0; flex: 0 0 auto;'}
    ">${escapeHtml(caption)}</figcaption>`
  }

  /** Прежняя фиксированная сетка — для стилизованных пресетов collage и polaroid */
  private renderFramedGridBody(params: {
    pagePhotos: GalleryPagePhoto[]
    layout: GalleryLayout
    configuredColumns?: number
    twoPerPageLayout: string
    photosPerPage: number
    gapMm: number
    availableContentHeightMm: number
    contentWidthMm: number
    globalStartIndex: number
    showCaptions: boolean
    polaroidColumnsOverride?: number
  }): string {
    const {
      pagePhotos,
      layout,
      configuredColumns,
      twoPerPageLayout,
      photosPerPage,
      gapMm,
      availableContentHeightMm,
      contentWidthMm,
      globalStartIndex,
      showCaptions,
      polaroidColumnsOverride,
    } = params
    const { colors } = this.ctx.theme

    const isTwoPerPage = photosPerPage === 2 && pagePhotos.length === 2
    let columns = polaroidColumnsOverride ?? this.getFramedColumns(pagePhotos.length, layout, configuredColumns, photosPerPage, twoPerPageLayout)
    // Worker portions have already been assigned a single page. A one-photo
    // portion can still use the full width; never silently emit a 0mm image.
    if (this.portionContext && layout === 'polaroid' && pagePhotos.length === 1) columns = 1
    const estimatedRows = Math.max(1, Math.ceil(pagePhotos.length / Math.max(columns, 1)))
    const maxCardHeightMm = Math.max(
      72,
      Math.floor((availableContentHeightMm - gapMm * (estimatedRows - 1)) / estimatedRows)
    )
    const targetCardHeightMm =
      layout === 'collage'
        ? pagePhotos.length <= 3
          ? 125
          : pagePhotos.length <= 5
            ? 110
            : 95
        : pagePhotos.length === 1
          ? 210
          : pagePhotos.length === 2
            ? (isTwoPerPage && twoPerPageLayout === 'vertical' ? 120 : 175)
            : pagePhotos.length <= 4
              ? 130
              : pagePhotos.length <= 6
                ? 110
                : 95
    const polaroidLabels = this.getPolaroidLabels(pagePhotos, globalStartIndex, showCaptions)
    const columnWidthMm = (contentWidthMm - gapMm * Math.max(0, columns - 1)) / Math.max(columns, 1)
    const polaroidCaptionMm = layout === 'polaroid'
      ? polaroidCaptionBlockMm(polaroidLabels, columnWidthMm) + (this.portionContext ? CAPTION_GAP_MM : 0)
      : 0
    const workerCaptionReserve = this.portionContext && (layout === 'polaroid' || showCaptions) ? CAPTION_BLOCK_MM : 0
    const fittedPolaroidHeight = layout === 'polaroid'
      ? fitPolaroidImageHeightMm({
          rows: estimatedRows,
          columns,
          availableContentHeightMm,
          contentWidthMm,
          gapMm,
          captionMm: polaroidCaptionMm,
          targetImageHeightMm: targetCardHeightMm,
        })
      : null
    if (!this.portionContext && fittedPolaroidHeight !== null && fittedPolaroidHeight < MIN_POLAROID_IMAGE_MM) {
      throw new Error('PDF_GALLERY_POLAROID_PAGE_UNFIT')
    }
    // Worker portions retain their immutable source/occurrence boundaries. If
    // this candidate is too dense, emit a positive frame and full caption so
    // the existing physical overflow measurement can subdivide or detach it;
    // returning a zero-height image could otherwise conceal the loss.
    const workerFitHeight = fittedPolaroidHeight !== null && this.portionContext
      ? Math.max(MIN_POLAROID_IMAGE_MM, fittedPolaroidHeight) : fittedPolaroidHeight
    const cardHeightMm = workerFitHeight ?? Math.min(targetCardHeightMm, maxCardHeightMm - workerCaptionReserve)
    const singleCardHeightMm = workerFitHeight ?? Math.min(210, availableContentHeightMm - workerCaptionReserve)
    const imageHeight = `${cardHeightMm}mm`
    const singleImageHeight = `${singleCardHeightMm}mm`

    // Full-sheet Polaroid images must honor the fitted height. A flex:1
    // image wrapper takes its intrinsic minimum from the image and can grow
    // a grid row beyond the printable page. Worker candidates keep their
    // existing physical-overflow subdivision semantics.
    const gridContainerStyle = `display: grid; grid-template-columns: repeat(${columns}, 1fr); gap: ${gapMm}mm; align-items: stretch;`

    const itemsHtml = pagePhotos
      .map((photo, index) => {
        const globalIndex = globalStartIndex + index

        const polaroidRotation = index % 2 === 0 ? '-2.5deg' : '2.4deg'
        const polaroidStyle =
          layout === 'polaroid'
            ? `padding: 1.5mm; padding-bottom: 0; background: #fff; transform: rotate(${polaroidRotation});`
            : ''

        const collageHero = layout === 'collage' && index === 0
        const collageSpan = collageHero ? 'grid-column: span 2; grid-row: span 2;' : ''
        // Featured-ячейка коллажа охватывает grid-row: span 2, поэтому её высота
        // должна равняться двум рядам вторичных ячеек плюс разделяющий gap
        // (featured = 2×rowH + gap). Вычисляем от того же cardHeightMm, чтобы ряды
        // featured и secondary совпадали и коллаж точно помещался в printable-высоту
        // без среза нижнего ряда через overflow:hidden (#300).
        const collageHeroHeightMm = cardHeightMm * 2 + gapMm
        const resolvedHeight = collageHero ? `${collageHeroHeightMm}mm` : imageHeight
        const isSingle = pagePhotos.length === 1
        const imgHeightStyle = `height: ${layout === 'polaroid' ? imageHeight : (isSingle ? singleImageHeight : resolvedHeight)};`

        const borderRadiusValue = this.increaseBorderRadius(this.ctx.theme.blocks.borderRadius, 2)

        const numberBadge = `
          <span style="
            position: absolute;
            bottom: 6px;
            right: 6px;
            background: rgba(0,0,0,0.5);
            color: white;
            font-size: 7pt;
            padding: 2px 6px;
            border-radius: 4px;
            font-weight: 600;
            z-index: 1;
          ">${globalIndex + 1}</span>
        `

        const polaroidCaptionText = polaroidLabels[index]
        const polaroidCaption = this.portionContext
          ? layout === 'polaroid'
            ? this.renderCompleteCaption(polaroidCaptionText, globalIndex, showCaptions && !!photo.caption)
            : showCaptions && photo.caption ? this.renderCompleteCaption(photo.caption, globalIndex) : ''
          : layout === 'polaroid' ? `
          <div style="
            height: ${polaroidCaptionMm}mm;
            display: flex;
            align-items: center;
            justify-content: center;
            min-width: 0;
            overflow: visible;
            font-size: 8pt;
            line-height: 1.35;
            text-align: center;
            color: ${colors.textSecondary || '#666'};
            font-family: ${this.ctx.theme.typography.bodyFont};
            font-weight: 500;
          "><span style="display: block; width: 100%; overflow-wrap: anywhere; white-space: normal;">${escapeHtml(polaroidCaptionText)}</span></div>
        ` : ''

        return `
      <div class="gallery-photo-frame" style="
        ${collageSpan}
        border-radius: ${borderRadiusValue};
        overflow: ${this.portionContext ? 'visible' : 'hidden'};
        position: relative;
        box-shadow: ${this.ctx.theme.blocks.shadow};
        background: ${layout === 'polaroid' ? '#fff' : colors.surfaceAlt};
        ${polaroidStyle}
        ${layout === 'polaroid' ? 'display: flex; flex-direction: column;' : ''}
        ${layout === 'polaroid' ? '' : 'padding: 0;'}
      ">${this.portionContext && this.ctx.settings?.captionPosition === 'top' ? `\n        ${polaroidCaption}` : ''}
        <div style="position: relative; width: 100%; ${imgHeightStyle} overflow: hidden; ${layout === 'polaroid' ? (this.portionContext ? 'flex: 1;' : 'flex: 0 0 auto; min-height: 0;') : ''}">
          <img src="${escapeHtml(photo.url)}" alt=""
            loading="eager" decoding="sync" aria-hidden="true"
            style="
              position: absolute;
              top: 0; left: 0;
              width: 100%;
              height: 100%;
              object-fit: cover;
              display: block;
              filter: blur(28px) brightness(0.55) saturate(0.4);
              transform: scale(1.2);
              ${getImageFilterStyle(this.ctx)}
            "
            onerror="this.style.display='none';" />
          <img src="${escapeHtml(photo.url)}" alt="${i18nT("export:services.pdf_export.generators.v2.runtime.renderers.GalleryPageRenderer.div_class_gallery_photo_frame_style_value1_b_5f3278b4.text01", { value13: globalIndex + 1 })}"
            loading="eager" decoding="sync"
            style="
              position: relative;
              width: 100%;
              height: 100%;
              object-fit: contain;
              display: block;
              z-index: 1;
              ${getImageFilterStyle(this.ctx)}
            "
            onerror="this.style.display='none'; this.parentElement.style.background='${colors.surfaceAlt}';" />
          ${numberBadge}
        </div>
        ${this.portionContext && this.ctx.settings?.captionPosition === 'top' ? '' : polaroidCaption}
      </div>
    `
      })
      .join('')

    return `<div style="${gridContainerStyle}">${itemsHtml}</div>`
  }

  private getFramedColumns(count: number, layout: GalleryLayout, configuredColumns: number | undefined, photosPerPage: number, twoPerPageLayout: string): number {
    const defaultColumns = calculateOptimalColumns(count, layout)
    const isTwoPerPage = photosPerPage === 2 && count === 2
    const printDefaultColumns = layout === 'collage' ? count <= 1 ? 1 : 3
      : count === 1 ? 1 : isTwoPerPage && twoPerPageLayout === 'vertical' ? 1
        : count === 2 ? 2 : Math.min(2, defaultColumns)
    return configuredColumns ? Math.max(1, Math.min(4, configuredColumns)) : printDefaultColumns
  }

  private getPolaroidLabels(photos: GalleryPagePhoto[], start: number, showCaptions: boolean): string[] {
    return photos.map((photo, index) => showCaptions && photo.caption ? photo.caption
      : i18nT('export:services.pdf_export.generators.v2.runtime.renderers.GalleryPageRenderer.foto_value1_dddeabe9', { value1: start + index + 1 }))
  }

  private polaroidPageFits(photos: GalleryPagePhoto[], start: number, columns: number,
    contentWidthMm: number, contentHeightMm: number, gapMm: number, showCaptions: boolean): boolean {
    const columnWidthMm = (contentWidthMm - gapMm * (columns - 1)) / columns
    const captionMm = polaroidCaptionBlockMm(this.getPolaroidLabels(photos, start, showCaptions), columnWidthMm)
    // The target aesthetic height cannot be smaller than the minimum below;
    // actual rendering applies its existing smaller shortcut only above it.
    return fitPolaroidImageHeightMm({ rows: Math.ceil(photos.length / columns), columns,
      availableContentHeightMm: contentHeightMm, contentWidthMm, gapMm, captionMm,
      targetImageHeightMm: MIN_POLAROID_IMAGE_MM }) >= MIN_POLAROID_IMAGE_MM
  }

  private planCaptionAwarePages(input: {
    photos: GalleryPagePhoto[]
    layout: GalleryLayout
    showCaptions: boolean
    photosPerPage: number
    contentWidthMm: number
    contentHeightMm: number
    gapMm: number
    configuredColumns?: number
    twoPerPageLayout: string
  }): GalleryPagePlan[] {
    const chunks: GalleryPagePhoto[][] = []
    const pageSize = Math.max(1, input.photosPerPage)
    for (let start = 0; start < input.photos.length; start += pageSize) {
      chunks.push(input.photos.slice(start, start + pageSize))
    }
    const legacy = chunks.map((pagePhotos) => ({ photos: pagePhotos, fullCaptions: false }))
    // A canonical segment is already one planned page. Splitting it again makes
    // the renderer disagree with the planner (#5404 stays on the full gallery).
    if (this.portionContext) return legacy
    if (input.layout === 'polaroid') {
      const plans: GalleryPagePlan[] = []
      let offset = 0
      for (const chunk of chunks) {
        let local = 0
        while (local < chunk.length) {
          let fitted: GalleryPagePhoto[] | undefined
          for (let count = 1; local + count <= chunk.length; count += 1) {
            const candidate = chunk.slice(local, local + count)
            const columns = this.getFramedColumns(count, 'polaroid', input.configuredColumns, input.photosPerPage, input.twoPerPageLayout)
            if (!this.polaroidPageFits(candidate, offset + local, columns, input.contentWidthMm, input.contentHeightMm, input.gapMm, input.showCaptions)) break
            fitted = candidate
          }
          if (fitted) {
            plans.push({ photos: fitted, fullCaptions: false })
            local += fitted.length
          } else {
            const single = [chunk[local]]
            if (!this.polaroidPageFits(single, offset + local, 1, input.contentWidthMm, input.contentHeightMm, input.gapMm, input.showCaptions)) {
              throw new Error('PDF_GALLERY_POLAROID_PAGE_UNFIT')
            }
            plans.push({ photos: single, fullCaptions: false, polaroidColumnsOverride: 1 })
            local += 1
          }
        }
        offset += chunk.length
      }
      return plans
    }
    if (input.layout !== 'grid' || !input.showCaptions || !input.photos.some((photo) => photo.caption?.trim())) {
      return legacy
    }
    let expanded = false
    const plans: GalleryPagePlan[] = []
    for (const chunk of chunks) {
      if (legacyCaptionGridFits(chunk, input.contentWidthMm, input.contentHeightMm, input.gapMm)) {
        plans.push({ photos: chunk, fullCaptions: false })
        continue
      }
      expanded = true
      for (const page of splitReadableCaptionPages(chunk, input.contentWidthMm, input.contentHeightMm, input.gapMm)) {
        plans.push({ photos: page.rows.flat(), fullCaptions: true, readableLayout: page })
      }
    }
    return expanded ? plans : legacy
  }

  /** Count the actual printable caption-aware plan for the TOC. */
  captionAwareGalleryPageCount(travel: TravelForBook): number | null {
    const settings = this.ctx.settings
    const layout = settings?.galleryLayout || 'grid'
    if (layout === 'polaroid') return this.renderPages(travel, 1).length
    // Match the existing full-gallery policy: captionPosition 'none' does not
    // override explicitly enabled author captions in this renderer.
    if (layout !== 'grid' || settings?.showCaptions === false) return null
    const captioned = (travel.gallery || []).some((item) => typeof item !== 'string' && !!item?.caption?.trim())
    return captioned ? this.renderPages(travel, 1).length : null
  }

  private parseMm(value: string | undefined, fallback: number): number {
    if (!value) return fallback
    const match = value.trim().match(/^(-?\d+(?:\.\d+)?)mm$/i)
    if (!match) return fallback
    const parsed = Number(match[1])
    return Number.isFinite(parsed) ? parsed : fallback
  }

  private increaseBorderRadius(value: string, addPx: number): string {
    const match = value.trim().match(/^(\d+(?:\.\d+)?)(px|mm|rem|em|%)$/)
    if (!match) return value
    const num = parseFloat(match[1]) + addPx
    return `${num}${match[2]}`
  }
}
