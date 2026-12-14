import { useEffect, useRef, type Ref } from 'react'
import { useRouter, type Href } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'
import { Platform, Pressable, StyleSheet, View, type ViewInstance, type TextInstance } from 'react-native'

import type { PlaceRequest } from '@/api/placeRequests'
import Button from '@/components/ui/Button'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { Body, Caption, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useResponsive } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { useTranslation } from '@/i18n/LocaleProvider'
import { openExternalUrl } from '@/utils/externalLinks'
import { recoverWebFocus } from '@/utils/webFocusRecovery'
import { trackPlaceContribution } from '@/utils/placeContributionAnalytics'
import { presentPreviewCredit } from '@/utils/placePreviewCredit'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import { buildPlaceRequestCreateHref, normalizePlaceRequestRegion, type PlaceContributionSource } from '@/utils/placeRequestCreateIntent'

export default function PlaceRequestCard({
  request,
  regionLabel,
  source,
  selectedRegion,
  readMoreHref,
  readMoreRef,
  recoverHeadingFocus = false,
}: {
  request: PlaceRequest
  regionLabel: string
  source: PlaceContributionSource
  selectedRegion?: string | null
  /**
   * In a collection the history is clamped and «Читать далее» opens the place's
   * own view at this address (#3511: a real `<a href>` on web).
   */
  readMoreHref?: string
  /** Цель возврата фокуса, когда человек вернулся из подробностей этого места (#3699). */
  readMoreRef?: Ref<ViewInstance>
  /** The previous link/button disappears when opening this full card on web. */
  recoverHeadingFocus?: boolean
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { isMobile } = useResponsive()
  const router = useRouter()
  const { id, name, description, preview, publicTravelUrl, status } = request
  const isOpen = status === 'open'
  const headingRef = useRef<TextInstance>(null)
  const isHeadingFocusTarget = Platform.OS === 'web' && recoverHeadingFocus
  useEffect(() => {
    if (isHeadingFocusTarget) recoverWebFocus(headingRef.current as unknown as HTMLElement | null)
  }, [id, isHeadingFocusTarget])
  const impression = useTrackedImpression(`place-contribution:${source}:${id}`, () => {
    if (isOpen) trackPlaceContribution('impression', { source, requestId: id })
  })
  const mediaHeight = source === 'map'
    ? 220
    : readMoreHref
      ? (isMobile ? 240 : 280)
      : (isMobile ? 300 : 420)

  function openEditor() {
    trackPlaceContribution('cta', { source, requestId: id, mode: 'full', action: 'create' })
    router.push(buildPlaceRequestCreateHref({ requestId: id, source }, 'full') as Href)
  }

  function openMap() {
    trackPlaceContribution('cta', { source, requestId: id, action: 'map' })
    const region = Platform.OS === 'web' ? normalizePlaceRequestRegion(selectedRegion) : null
    router.push({
      pathname: '/map',
      params: { place_request_id: id, ...(region ? { place_request_region: region } : {}) },
    })
  }

  // #3511: credits are external links; a malformed URL yields no props → the link is not rendered.
  const openCredit = (url: string) => { void openExternalUrl(url) }
  const sourceLinkProps = preview ? webLinkPressProps({ href: preview.sourceUrl, external: true, openNative: openCredit }) : {}
  const licenseLinkProps = preview ? webLinkPressProps({ href: preview.licenseUrl, external: true, openNative: openCredit }) : {}
  const hasLink = (props: { href?: string; onPress?: unknown }) => Boolean(props.href || props.onPress)

  const credit = preview ? presentPreviewCredit(preview.credit) : null
  const creditLabel = credit?.kind === 'reference'
    ? credit.subject === 'lake'
      ? t('places:contributions.aiLakeReferenceCredit', { attribution: credit.attribution })
      : t('places:contributions.aiReferenceCredit', { attribution: credit.attribution })
    : credit?.kind === 'description'
      ? t('places:contributions.aiDescriptionCredit')
      : credit?.text
  const sourceLabel = credit?.kind === 'reference'
    ? t('places:contributions.referencePhotoSource')
    : credit?.kind === 'description'
      ? t('places:contributions.descriptionSource')
      : t('places:contributions.source')

  const statusLabel = isOpen
    ? t('places:contributions.statusOpen')
    : status === 'fulfilled'
      ? t('places:contributions.fulfilled')
      : t('places:contributions.unavailable')

  const writeArticleLabel = t('places:contributions.writeArticle')
  const viewMapLabel = t('places:contributions.viewMap')
  const readStoryLabel = t('places:contributions.readStory')

  return (
    <View
      ref={impression.ref}
      onLayout={impression.onLayout}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
        Platform.OS === 'web'
          ? styles.cardShadow
          : { shadowColor: colors.text, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 2 },
      ]}
      testID={`place-request-card-${id}`}
    >
      <View style={styles.media}>
        <ImageCardMedia
          src={preview?.url ?? null}
          alt={preview ? name : ''}
          height={mediaHeight}
          width="100%"
          fit="contain"
          blurBackground
        />
        <View
          style={[styles.badge, { backgroundColor: colors.surface, borderColor: colors.border }]}
          pointerEvents="none"
        >
          <Feather
            name={isOpen ? 'heart' : status === 'fulfilled' ? 'check' : 'info'}
            size={14}
            color={isOpen ? colors.primaryDark : colors.textMuted}
          />
          <Body variant="small" numberOfLines={1} color={isOpen ? colors.primaryText : colors.textMuted}>
            {statusLabel}
          </Body>
        </View>
      </View>
      <View style={styles.content}>
        <View style={styles.copy}>
          <Heading
            level={3}
            {...(isHeadingFocusTarget ? { ref: headingRef, tabIndex: -1 } : null)}
          >
            {name}
          </Heading>
          <Body variant="small" muted>
            {request.categoryName ? `${regionLabel} · ${request.categoryName}` : regionLabel}
          </Body>
          {description ? (
            <View style={styles.section}>
              <Caption>{t('places:contributions.aboutPlace')}</Caption>
              <Body numberOfLines={readMoreHref ? DESCRIPTION_PREVIEW_LINES : undefined}>{description}</Body>
              {readMoreHref ? (
                <Pressable
                  ref={readMoreRef}
                  {...webLinkPressProps({ href: readMoreHref, navigate: () => router.push(readMoreHref as Href) })}
                  accessibilityRole="link"
                  accessibilityLabel={`${t('places:contributions.readMore')}: ${name}`}
                  style={styles.creditLink}
                  testID={`place-request-read-more-${request.id}`}
                >
                  <Body variant="small" color={colors.primaryText}>{t('places:contributions.readMore')}</Body>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {preview ? (
            <View style={styles.credit}>
              <Caption>{creditLabel}</Caption>
              <View style={styles.creditLinks}>
                {hasLink(sourceLinkProps) ? (
                  <Pressable {...sourceLinkProps} accessibilityRole="link" style={styles.creditLink}>
                    <Body variant="small" color={colors.primaryText}>{sourceLabel}</Body>
                  </Pressable>
                ) : null}
                {hasLink(licenseLinkProps) ? (
                  <Pressable {...licenseLinkProps} accessibilityRole="link" style={styles.creditLink}>
                    <Body variant="small" color={colors.primaryText}>{t('places:contributions.license')}</Body>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
        <View style={styles.actions}>
          {isOpen ? (
            <>
              <Button
                label={writeArticleLabel}
                accessibilityLabel={`${writeArticleLabel}: ${name}`}
                onPress={openEditor}
                style={styles.actionButton}
              />
              {source !== 'map' && (
                <Button
                  label={viewMapLabel}
                  accessibilityLabel={`${viewMapLabel}: ${name}`}
                  onPress={openMap}
                  variant="secondary"
                  style={styles.actionButton}
                />
              )}
            </>
          ) : status === 'fulfilled' && publicTravelUrl ? (
            <Button
              label={readStoryLabel}
              accessibilityLabel={`${readStoryLabel}: ${name}`}
              onPress={() => router.push(publicTravelUrl as Href)}
              style={styles.actionButton}
            />
          ) : null}
        </View>
      </View>
    </View>
  )
}

const DESCRIPTION_PREVIEW_LINES = 4

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderWidth: 1,
    borderRadius: DESIGN_TOKENS.radii.xl,
    overflow: 'hidden',
  },
  cardShadow: { boxShadow: DESIGN_TOKENS.shadows.card },
  media: { position: 'relative' },
  badge: {
    position: 'absolute',
    top: DESIGN_TOKENS.spacing.sm,
    left: DESIGN_TOKENS.spacing.sm,
    zIndex: 2,
    maxWidth: '88%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.xs,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
    borderRadius: DESIGN_TOKENS.radii.pill,
    borderWidth: 1,
  },
  content: {
    flex: 1,
    gap: DESIGN_TOKENS.spacing.md,
    padding: DESIGN_TOKENS.spacing.md,
    paddingTop: DESIGN_TOKENS.spacing.sm,
  },
  copy: { gap: DESIGN_TOKENS.spacing.xs },
  section: { gap: DESIGN_TOKENS.spacing.xxs, marginTop: DESIGN_TOKENS.spacing.xs },
  credit: { marginTop: DESIGN_TOKENS.spacing.xs, gap: DESIGN_TOKENS.spacing.xxs },
  creditLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.md },
  creditLink: { minHeight: DESIGN_TOKENS.touchTarget.minHeight, justifyContent: 'center' },
  actions: {
    marginTop: 'auto',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.sm,
  },
  actionButton: { maxWidth: '100%', flexShrink: 1 },
})
