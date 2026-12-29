import React, { Suspense, memo, useCallback, useEffect, useMemo, useState } from 'react'
import { Platform, Pressable, Text, View, type StyleProp, type TextStyle } from 'react-native'
import { usePathname } from 'expo-router'
import { publicArticleReadingTarget } from '@/components/travel/reading/articleReadingPublicPath'

import type { Travel } from '@/types/types'

import type { AnchorsMap } from '../TravelDetailsTypes'
import { useTravelDetailsStyles } from '../TravelDetailsStyles'
import { CollapsibleSection } from './CollapsibleSection'
import { resolveTravelAuthoredLocale } from '../travelAuthoredLocale'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { travelArticleWhen } from '@/utils/travelArticleWhen'
import { getLocaleDisplayName } from '@/i18n/localeLabels'
import type { SupportedLocale } from '@/i18n/config'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { articleSlotSource } from '@/components/games/slot/articleSlotSource'
import TravelDescription from '@/components/travel/TravelDescription'
import ArticleReaderFrame from '@/components/travel/reading/ArticleReaderFrame'
import TravelUpdatedLine from '@/components/travel/details/TravelUpdatedLine'
import { buildArticleBodyMediaIndex } from '@/components/travel/stableContent/articleBodyMedia'
import { safeGetYoutubeId } from '@/utils/travelMedia'
import { resolveServerRichTextHtml } from '@/utils/serverSafeHtml'
import { htmlToPlainText } from '@/utils/seoText'
import { useTravelDetailsContentSectionModel } from '../hooks/useTravelDetailsContentSectionModel'
import YouTubeSectionSlot from './YouTubeSectionSlot'
import DeferredQuestForCitySection from './DeferredQuestForCitySection'
import TravelLinkGraphSection from './TravelLinkGraphSection'
import TravelInTripLine from './TravelInTripLine'
import TravelArticleEndHydrationBoundary from './TravelArticleEndHydrationBoundary'
import TravelAdventTeaserLine from './TravelAdventTeaserLine'
import { useTravelLoaderPayload } from '../travelLoaderData'
import { TravelDetailsDeferredTransition, TravelDetailsMeasuredFlow } from '@/components/travel/details/TravelDetailsDeferredTransition'
import { selectTravelArticleNextAction } from './selectTravelArticleNextAction'
import { translate as i18nT } from '@/i18n'
import { getTabA11yProps, getTabListA11yProps } from '@/utils/a11yTabRoles'
import { buildTravelPath } from '@/utils/routePaths'
import { getPublishedTravelAnalyticsId } from '@/utils/travelDetailAnalytics'
import { ArticleAnswerNativeTargetsContext, useTravelArticleAnswerBody } from '../useTravelArticleAnswer'

// Один async-чанк отложенных виджетов страницы (travelPageDeferredWidgets):
// медали автора в сайдбаре, плашка peer-badge, рамка блока «В дорогу» (#4275) и ссылка
// «что дальше» и приглашение «Поделитесь поездкой» под статьёй.
const TravelPeerBadgePrompt = React.lazy(() =>
  Promise.resolve(import('../travelPageDeferredWidgets')).then((m) => ({ default: m.TravelPeerBadgePrompt })),
)
const TravelInTripPanel = React.lazy(() =>
  Promise.resolve(import('../travelPageDeferredWidgets')).then((m) => ({ default: m.TravelInTripPanel })),
)
const TravelArticleNextAction = React.lazy(() =>
  Promise.resolve(import('../travelPageDeferredWidgets')).then((m) => ({ default: m.TravelArticleNextAction })),
)
const TravelArticleShareTripCta = React.lazy(() =>
  Promise.resolve(import('../travelPageDeferredWidgets')).then((m) => ({ default: m.TravelArticleShareTripCta })),
)
// The save-route block arrives at the same article end as the share CTA.
// Keep its Back-focus helper out of the entry chunk, with the same lazy render
// boundary and synchronous focus arming inside the already-loaded button.
const TravelRegisterCtaSection = React.lazy(() =>
  Promise.resolve(import('../travelPageDeferredWidgets')).then((m) => ({ default: m.TravelRegisterCtaSection })),
)


// #1499: выбор web/native переехал в платформенную пару
// `YouTubeSectionSlot(.web).tsx` — статический импорт native-ветки оставлял
// секцию YouTube в стартовом графе web.
const YouTubeSectionComponent = YouTubeSectionSlot

const SECTION_CONTENT_MARGIN_STYLE = { marginTop: 12 } as const
const WEB_SR_ONLY_HEADING_STYLE = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0,0,0,0)',
  whiteSpace: 'nowrap',
  borderWidth: 0,
} as const
const WEB_INTRO_STYLE = { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 } as const
const WEB_INTRO_TEXT_STYLE = { fontSize: 13, lineHeight: 20 } as const
const WEB_TEASERS_STYLE = { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 } as const
const VIDEO_PLACEHOLDER_STYLE = {
  width: '100%',
  aspectRatio: 16 / 9,
  borderRadius: DESIGN_TOKENS.radii.md,
  overflow: 'hidden',
} as const


function TravelContentLocaleNotice({ locale, style }: { locale: SupportedLocale; style: StyleProp<TextStyle> }) {
  const uiLocale = useLocaleRevision()
  if (locale === uiLocale) return null
  return (
    <Text style={style} testID="travel-content-locale-notice">
      {i18nT('travel:components.travel.details.contentLocaleNotice', {language:getLocaleDisplayName(locale)})}
    </Text>
  )
}

export const TravelDetailsContentSection: React.FC<{
  travel: Travel
  isMobile: boolean
  forceOpenKey: string | null
  anchors: AnchorsMap
}> = memo(function TravelDetailsContentSection({
  travel,
  isMobile,
  anchors,
  forceOpenKey,
}) {
  const pathname = usePathname()
  const readingTarget = Platform.OS === 'web' ? publicArticleReadingTarget(travel, pathname) : undefined
  const styles = useTravelDetailsStyles()
  const loaderPayload = useTravelLoaderPayload()
  const contentLocale = Platform.OS === 'web' ? resolveTravelAuthoredLocale(travel) : undefined
  const hasSelectedGraph = Platform.OS === 'web' && Boolean(loaderPayload?.linkGraph)
  const nextArticleAction = Platform.OS === 'web'
    ? selectTravelArticleNextAction(travel.id, loaderPayload?.linkGraph)
    : null
  const publish = (travel as any).publish
  const moderation = (travel as any).moderation
  // #709: canonical rich_text.*.safe_html с бэка, legacy-поля — fallback для старого payload
  const answerBody = useTravelArticleAnswerBody()
  const descriptionContent = answerBody ?? resolveServerRichTextHtml(travel.rich_text?.description, travel.description || '')
  const openRevision = answerBody?.openRevision ?? 0
  const [descriptionOpen, setDescriptionOpen] = useState(true)
  // Блок «В дорогу» загрузился пустым: строка-вход этой статьи уступает место строке квестов.
  const [inTripUnavailableFor, setInTripUnavailableFor] = useState<Travel['id'] | null>(null)
  const travelId = travel.id
  const handleInTripUnavailable = useCallback(() => setInTripUnavailableFor(travelId), [travelId])
  const [showPeerBadgePrompt, setShowPeerBadgePrompt] = useState(false)
  const visitWhen = travelArticleWhen(travel, useLocaleRevision())
  useEffect(() => {
    setShowPeerBadgePrompt(true)
  }, [])
  useEffect(() => {
    if (openRevision) setDescriptionOpen(true)
  }, [openRevision])
  const hasArticleText = useMemo(() => Boolean(htmlToPlainText(descriptionContent.html)), [descriptionContent.html])
  const recommendationContent = resolveServerRichTextHtml(travel.rich_text?.recommendation, travel.recommendation)
  const plusContent = resolveServerRichTextHtml(travel.rich_text?.plus, travel.plus)
  const minusContent = resolveServerRichTextHtml(travel.rich_text?.minus, travel.minus)
  // #1256: манифест покрывает только `description`, поэтому индекс уходит в одну
  // секцию. Строим один раз на payload: у длинной статьи это под сотню элементов.
  const articleBodyMedia = useMemo(
    () => buildArticleBodyMediaIndex(travel.media?.article_body),
    [travel.media?.article_body],
  )
  const {
    buildInsightControl,
    hasInsights,
    hasMinus,
    hasPlus,
    hasRecommendation,
    insightConfigs,
    mobileInsightKey,
    readingTimeLabel,
    setMobileInsightKey,
    setVideoRef,
    shouldLoadVideo,
    shouldRenderDescriptionSection,
    shouldUseMobileInsights,
  } = useTravelDetailsContentSectionModel({
    forceOpenKey,
    hasDescriptionContent: Boolean(descriptionContent.html.trim()),
    isMobile,
    moderation,
    publish,
    travel,
  })
  const visitLine = visitWhen.kind === 'date'
    ? i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.tripDateAndReadingTime', { date: visitWhen.text, readingTime: readingTimeLabel })
    : visitWhen.kind === 'month'
      ? i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.tripMonthAndReadingTime', { month: visitWhen.text, readingTime: readingTimeLabel })
      : visitWhen.kind === 'year'
        ? i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.tripYearAndReadingTime', { year: visitWhen.text, readingTime: readingTimeLabel })
        : readingTimeLabel

  const setVideoSectionRef = useCallback(
    (node: unknown) => {
      if (anchors.video && typeof anchors.video === 'object') {
        ;(anchors.video as any).current = node
      }
      setVideoRef(node)
    },
    [anchors.video, setVideoRef],
  )

  // На web время чтения делит ряд с кнопками чтения прямо над текстом: вступление статьи
  // занимает два ряда — строки-входы и этот. Дата поездки там уже стоит выше, в `QuickFacts`.
  // В приложении кнопок нет: своя строка с датой идёт первой.
  const introTextStyle = Platform.OS === 'web' ? [styles.descriptionIntroText, WEB_INTRO_TEXT_STYLE] : styles.descriptionIntroText
  const intro = (
    <View style={Platform.OS === 'web' ? WEB_INTRO_STYLE : styles.descriptionIntroWrapper}>
      <Text style={introTextStyle} testID="travel-reading-time">
        {Platform.OS === 'web' ? readingTimeLabel : visitLine}
      </Text>
      <TravelUpdatedLine travel={travel} style={introTextStyle} compact={Platform.OS === 'web'} />
      {contentLocale && <TravelContentLocaleNotice locale={contentLocale} style={introTextStyle} />}
    </View>
  )

  // Читатель сначала получает саму статью; призывы и квесты рядом идут после
  // текста, а не перед ним (#2774).
  return (
    <>
      {shouldRenderDescriptionSection && (
        <View
          ref={anchors.description}
          testID="travel-details-description"
          collapsable={false}
          accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.opisanie_marshruta_98e0c78f')}
          {...(Platform.OS === 'web' ? { dataSet: { sectionKey: 'description' } } : {})}
        >
          {/* This disclosure contains the author's description, not a table of contents. */}
          <CollapsibleSection
            title={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.contentsHeading')}
            open={descriptionOpen}
            onToggle={setDescriptionOpen}
            forceOpen={forceOpenKey === 'description'}
            iconName="menu-book"
            highlight="info"
          >
            <View style={styles.descriptionContainer}>
              {Platform.OS !== 'web' && intro}
              <View {...(Platform.OS === 'web' ? { style: WEB_TEASERS_STYLE, dataSet: { travelArticleTeasers: 'true' } } : {})}>
                {/* #3221, #4275: одна строка-вход на квесты города и занятия статьи; полные блоки — под текстом. */}
                <TravelInTripLine travel={travel} unavailable={inTripUnavailableFor === travel.id} />
                {/* #3563: вход в адвент-календарь — гости приходят на статью из поиска и дальше неё не идут. */}
                <TravelAdventTeaserLine />
              </View>
              {Platform.OS === 'web' && <h2 style={WEB_SR_ONLY_HEADING_STYLE as any}>{i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.contentsHeading')}</h2>}

              <ArticleAnswerNativeTargetsContext.Provider value={answerBody?.nativeTargets ?? null}>
                <ArticleReaderFrame key={travel.id} articleId={travel.id} intro={intro} hasTools={Boolean(readingTarget) && hasArticleText}>
                <TravelDescription
                  title={travel.name}
                  htmlContent={descriptionContent.html}
                  contentLang={contentLocale}
                  serverSanitized={descriptionContent.serverSanitized}
                  articleBodyMedia={articleBodyMedia}
                  analyticsTravelId={getPublishedTravelAnalyticsId(travel)}
                  readingTarget={readingTarget}
                  eager={Boolean(openRevision)}
                  noBox
                />
                </ArticleReaderFrame>
              </ArticleAnswerNativeTargetsContext.Provider>
              {/* #4275: «В дорогу» — сразу после текста, перед «следующей статьёй». */}
              {inTripUnavailableFor !== travel.id && articleSlotSource(travel) ? (
                <TravelArticleEndHydrationBoundary
                  key={`in-trip:${travel.id}`}
                  component={TravelInTripPanel}
                  props={{ travel, onUnavailable: handleInTripUnavailable }}
                />
              ) : null}
              {nextArticleAction ? (
                <Suspense fallback={null}>
                  <TravelArticleNextAction action={nextArticleAction} travel={travel} isMobile={isMobile} />
                </Suspense>
              ) : null}

              {!nextArticleAction ? (
                <TravelArticleEndHydrationBoundary
                  key={`register:${travel.id}`}
                  component={TravelRegisterCtaSection}
                  props={{
                    redirect: buildTravelPath(travel.slug, { encode: false }) ?? undefined,
                    travelId: travel.id,
                    title: travel.name,
                    imageUrl: travel.travel_image_thumb_url || travel.travel_image_thumb_small_url,
                  }}
                />
              ) : null}
              {/* The invitation arrives with the deferred widgets chunk, after SSR:
                  measured like the peer-badge prompt below, so a reader already
                  under the article end is not pushed by its row. */}
              <TravelDetailsMeasuredFlow isMobile={isMobile} testID="travel-article-share-trip-flow">
                <Suspense fallback={null}>
                  <TravelArticleShareTripCta travel={travel} isMobile={isMobile} />
                </Suspense>
              </TravelDetailsMeasuredFlow>

              {/* Кнопки «наверх» нет намеренно (#1023): навигацию покрывают sticky-табы секций */}
            </View>
          </CollapsibleSection>
        </View>
      )}

      {/* The prompt (~120–140 px) mounts after the article text, often when a
          reader has already jumped to the comments or footer. An unmeasured
          insertion here pushed that visible content down; the shared anchor
          geometry keeps it in place, as for the other late article blocks.
          Native renders the children as they are. */}
      <TravelDetailsMeasuredFlow isMobile={isMobile} testID="travel-details-peer-badge-transition">
        {showPeerBadgePrompt ? (
          <Suspense fallback={null}>
            <TravelPeerBadgePrompt travel={travel} isMobile={isMobile} hasArticleText={hasArticleText} />
          </Suspense>
        ) : null}
      </TravelDetailsMeasuredFlow>

      {!shouldRenderDescriptionSection && (
        <TravelDetailsMeasuredFlow isMobile={isMobile} testID="travel-article-share-trip-flow">
          <Suspense fallback={null}>
            <TravelArticleShareTripCta travel={travel} isMobile={isMobile} />
          </Suspense>
        </TravelDetailsMeasuredFlow>
      )}

      {Boolean(travel.youtube_link && safeGetYoutubeId(travel.youtube_link)) && (
        <View
          ref={setVideoSectionRef}
          style={[styles.sectionContainer, styles.contentStable]}
          collapsable={false}
          accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.video_marshruta_f83c004c')}
          {...(Platform.OS === 'web' ? { dataSet: { sectionKey: 'video' } } : {})}
        >
          <Text
            style={styles.sectionHeaderText}
            accessibilityRole={Platform.OS === 'web' ? ('heading' as any) : undefined}
            aria-level={2 as any}
          >
            {i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.video_3036068c')}</Text>
          <Text style={styles.sectionSubtitle}>{i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.odno_nazhatie_i_rolik_nachnet_proigryvatsya_9afa12cf')}</Text>
          <View style={SECTION_CONTENT_MARGIN_STYLE}>
            {shouldLoadVideo ? (
              <Suspense fallback={<View style={VIDEO_PLACEHOLDER_STYLE} />}>
                <YouTubeSectionComponent url={travel.youtube_link} />
              </Suspense>
            ) : (
              <View style={VIDEO_PLACEHOLDER_STYLE} />
            )}
          </View>
        </View>
      )}

      {shouldUseMobileInsights && (
        <View
          accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.vpechatleniya_avtora_2f076a9a')}
          style={[styles.sectionContainer, styles.mobileInsightTabsWrapper]}
          {...(Platform.OS === 'web' ? { dataSet: { travelMobileInsights: 'true' } } : {})}
        >
          <Text style={styles.mobileInsightLabel}>{i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.vpechatleniya_avtora_2f076a9a')}</Text>
          <View
            style={styles.mobileInsightTabs}
            {...getTabListA11yProps()}
            accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.vpechatleniya_avtora_2f076a9a')}
          >
            {insightConfigs.map((section) => (
              <Pressable
                key={section.key}
                onPress={() => setMobileInsightKey(section.key)}
                style={[
                  styles.mobileInsightChip,
                  mobileInsightKey === section.key && styles.mobileInsightChipActive,
                ]}
                {...getTabA11yProps(mobileInsightKey === section.key)}
                accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.pokazat_razdel_value1_3669c273', { value1: section.label })}
              >
                <Text
                  style={[
                    styles.mobileInsightChipText,
                    mobileInsightKey === section.key && styles.mobileInsightChipTextActive,
                  ]}
                >
                  {section.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {hasInsights && (
        <View collapsable={false}>
          {hasRecommendation && (
            <View
              key="recommendation"
              ref={anchors.recommendation}
              collapsable={false}
              accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.rekomendatsii_a20e5eec')}
              {...(Platform.OS === 'web' ? { dataSet: { sectionKey: 'recommendation' } } : {})}
            >
              <CollapsibleSection
                title={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.rekomendatsii_a20e5eec')}
                initiallyOpen={!isMobile}
                forceOpen={!isMobile && forceOpenKey === 'recommendation'}
                iconName="tips-and-updates"
                highlight="info"
                badgeLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.opyt_avtora_c4f274df')}
                {...buildInsightControl('recommendation')}
              >
                <View style={styles.descriptionContainer}>
                  <TravelDescription title={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.rekomendatsii_a20e5eec')} htmlContent={recommendationContent.html} serverSanitized={recommendationContent.serverSanitized} noBox />
                </View>
              </CollapsibleSection>
            </View>
          )}

          {hasPlus && (
            <View
              key="plus"
              ref={anchors.plus}
              collapsable={false}
              accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.plyusy_2eafad7c')}
              {...(Platform.OS === 'web' ? { dataSet: { sectionKey: 'plus' } } : {})}
            >
              <CollapsibleSection
                title={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.plyusy_2eafad7c')}
                initiallyOpen={!isMobile}
                forceOpen={!isMobile && forceOpenKey === 'plus'}
                iconName="thumb-up-alt"
                highlight="positive"
                badgeLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.chto_ponravilos_134b7cf3')}
                {...buildInsightControl('plus')}
              >
                <View style={styles.descriptionContainer}>
                  <TravelDescription title={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.plyusy_2eafad7c')} htmlContent={plusContent.html} serverSanitized={plusContent.serverSanitized} noBox />
                </View>
              </CollapsibleSection>
            </View>
          )}

          {hasMinus && (
            <View
              key="minus"
              ref={anchors.minus}
              collapsable={false}
              accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.minusy_626a3d5e')}
              {...(Platform.OS === 'web' ? { dataSet: { sectionKey: 'minus' } } : {})}
            >
              <CollapsibleSection
                title={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.minusy_626a3d5e')}
                initiallyOpen={!isMobile}
                forceOpen={!isMobile && forceOpenKey === 'minus'}
                iconName="thumb-down-alt"
                highlight="negative"
                badgeLabel={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.chto_smutilo_72420632')}
                {...buildInsightControl('minus')}
              >
                <View style={styles.descriptionContainer}>
                  <TravelDescription title={i18nT('travel:components.travel.details.sections.TravelDetailsContentSection.minusy_626a3d5e')} htmlContent={minusContent.html} serverSanitized={minusContent.serverSanitized} noBox />
                </View>
              </CollapsibleSection>
            </View>
          )}
        </View>
      )}

      {hasSelectedGraph ? <TravelLinkGraphSection travel={travel} styles={styles} /> : <TravelDetailsDeferredTransition
        key={travel.id}
        testID="travel-details-quest-transition"
        isMobile={isMobile}
        pending={false}
        placeholder={null}
        runtimeFrameReady
        allowEmptyRuntime
      >
        <DeferredQuestForCitySection travel={travel} styles={styles} />
      </TravelDetailsDeferredTransition>}
    </>
  )
})
