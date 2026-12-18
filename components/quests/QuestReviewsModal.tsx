import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import StarRating from '@/components/ui/StarRating'
import UserAvatar from '@/components/layout/UserAvatar'
import QuestModalSheet from '@/components/quests/QuestModalSheet'
import ContentSafetyActions from '@/components/safety/ContentSafetyActions'
import HiddenContentGate from '@/components/safety/HiddenContentGate'
import { makeContentRef } from '@/types/contentSafety'
import { useQuestReviews } from '@/hooks/useQuestsApi'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { QuestReview } from '@/api/quests'
import { resolveQuestReviewAuthoredLocale } from './questReviewAuthoredLocale'
import { formatDate, formatNumber, translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'

const FullscreenGallery = lazy(() => import('@/components/travel/FullscreenGallery'))

type Props = {
  questId: string
  visible: boolean
  onClose: () => void
}

/** Сторона квадратной плитки фото игрока в читалке отзывов (#1579). */
const PHOTO_TILE_SIZE = 96
const reviewPhotoPosition = (current: number, total: number) =>
  i18nT('quests:components.quests.QuestReviewInvite.photoStatus', { value1: current, value2: total })

const reviewPhotoAlt = () => Platform.OS === 'web'
  ? '' // No description is available; the named preview or frame status supplies the position.
  : i18nT('quests:components.quests.QuestReviewsModal.photoAlt')

const reviewPhotoLabel = (index: number, total: number) => Platform.OS === 'web'
  ? reviewPhotoPosition(index + 1, total)
  : reviewPhotoAlt()

const formatReviewDate = (iso: string | null): string | null => {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' })
}

const ReviewBody = Text as React.ComponentType<React.ComponentProps<typeof Text> & { lang?: string }>

function ReviewItem({ questId, review, styles, onPhotoPress }: {
  questId: string
  review: QuestReview
  styles: ReturnType<typeof createStyles>
  onPhotoPress: (review: QuestReview, index: number) => void
}) {
  const { t } = useTranslation()
  const dateText = formatReviewDate(review.createdAt)
  const { id, createdAt, liked } = review
  const [verified, setVerified] = useState<{ questId: string; id: number; createdAt: string | null; liked: string } | null>(null)
  useEffect(() => {
    if (Platform.OS !== 'web') return
    let cancelled = false
    void resolveQuestReviewAuthoredLocale(questId, id, createdAt, liked).then((locale) => {
      if (!cancelled) setVerified(locale === 'ru' ? { questId, id, createdAt, liked } : null)
    })
    return () => { cancelled = true }
  }, [questId, id, createdAt, liked])
  const likedLang = verified && verified.questId === questId && verified.id === id &&
    verified.createdAt === createdAt && verified.liked === liked ? 'ru' : undefined
  // #2133 (Apple 1.2): жалоба/скрытие отзыва; автор с #2163/#2169 — блокировка и
  // скрытое меню на своём отзыве. Фото отзыва покрывает жалоба на сам отзыв.
  const safetyRef = useMemo(
    () => makeContentRef('quest_review', review.id, review.authorId),
    [review.id, review.authorId],
  )
  return (
    <HiddenContentGate contentRef={safetyRef}>
      <View style={styles.reviewItem} testID={`quest-review-item-${review.id}`}>
        <View style={styles.reviewHeader}>
          <UserAvatar uri={review.authorAvatar} size="md" />
          <View style={styles.reviewHeaderText}>
            <Text style={styles.reviewAuthor} numberOfLines={1}>
              {review.authorName || i18nT('quests:components.quests.QuestReviewsModal.defaultAuthorName')}
            </Text>
            {dateText ? <Text style={styles.reviewDate}>{dateText}</Text> : null}
          </View>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={t('quests:components.quests.QuestReviewsModal.ratingLabel', {
              rating: formatNumber(review.rating),
            })}
          >
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
              <StarRating rating={review.rating} size="small" showValue={false} showCount={false} />
            </View>
          </View>
          <ContentSafetyActions
            contentRef={safetyRef}
            authorName={review.authorName}
            testIDPrefix={`quest-review-${review.id}-safety`}
          />
        </View>

        {review.liked ? (
          <View style={styles.reviewBlock}>
            <Text style={styles.reviewBlockLabel}>{i18nT('quests:components.quests.QuestReviewsModal.ponravilos_dc466c74')}</Text>
            <ReviewBody style={styles.reviewBlockText} lang={likedLang}>{review.liked}</ReviewBody>
          </View>
        ) : null}

        {review.disliked ? (
          <View style={styles.reviewBlock}>
            <Text style={styles.reviewBlockLabel}>{i18nT('quests:components.quests.QuestReviewsModal.chto_uluchshit_74a4d291')}</Text>
            <Text style={styles.reviewBlockText}>{review.disliked}</Text>
          </View>
        ) : null}

        {/* Фото игрока (#1575/#1576). Сервер уже отдал только промодерированные и
            не больше трёх, поэтому клиенту нечего фильтровать. Пустой список не
            должен оставлять пустое место — блок целиком не монтируется. */}
        {review.photos.length > 0 ? (
          <View style={styles.reviewBlock} testID={`quest-review-photos-${review.id}`}>
            <Text style={styles.reviewBlockLabel}>
              {i18nT('quests:components.quests.QuestReviewsModal.photosLabel')}
            </Text>
            <View style={styles.photoRow}>
              {review.photos.map((photo, index) => (
                // Через `ImageCardMedia`, а не голый `ExpoImage`: это единственный
                // путь доставки заливки полей и ресайза по прокси в проекте
                // (docs/RULES.md → Images and placeholders). Голая картинка тянула
                // бы в плитку 96×96 ОРИГИНАЛ снимка с телефона — та же ошибка, что
                // чинили в #1115 на обложке квеста. `contain` обязателен:
                // пропорции снимка игрока сохраняются, поле заливается фоном слота.
                <Pressable
                  key={photo.id}
                  onPress={() => onPhotoPress(review, index)}
                  accessibilityRole="button"
                  accessibilityLabel={reviewPhotoLabel(index, review.photos.length)}
                  testID={`quest-review-photo-open-${photo.id}`}
                >
                  <ImageCardMedia
                    src={photo.url}
                    width={PHOTO_TILE_SIZE}
                    height={PHOTO_TILE_SIZE}
                    borderRadius={DESIGN_TOKENS.radii.sm}
                    fit="contain"
                    alt={reviewPhotoAlt()}
                    style={styles.photoTile}
                    testID={`quest-review-photo-${photo.id}`}
                  />
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </HiddenContentGate>
  )
}

function QuestReviewsModal({ questId, visible, onClose }: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { data, isLoading, isError, refetch } = useQuestReviews(questId, visible)
  const [gallery, setGallery] = useState<{
    images: { url: string; alt: string }[]
    initialIndex: number
  } | null>(null)

  const openGallery = useCallback((review: QuestReview, initialIndex: number) => {
    setGallery({
      // Quest review photo IDs are not travel gallery IDs; safety actions stay on the review.
      images: review.photos.map((photo) => ({
        url: photo.url,
        alt: reviewPhotoAlt(),
      })),
      initialIndex,
    })
  }, [])
  const closeGallery = useCallback(() => setGallery(null), [])

  useEffect(() => {
    setGallery(null)
  }, [questId, visible])

  const reviews = data ?? []

  const reviewsSheet = (
    <QuestModalSheet
      visible={visible}
      nameWebDialog
      onClose={onClose}
      title={i18nT('quests:components.quests.QuestReviewsModal.otzyvy_o_kveste_0e87f487')}
      closeLabel={i18nT('common:action.close')}
      overlayLabel={i18nT('quests:components.quests.QuestReviewsModal.zakryt_otzyvy_3d58b380')}
      testID="quest-reviews-modal"
      closeTestID="quest-reviews-close"
    >
      {isLoading ? (
        <View style={styles.stateBox} testID="quest-reviews-loading">
          <ActivityIndicator color={colors.primaryDark} />
        </View>
      ) : isError ? (
        <View style={styles.stateBox} testID="quest-reviews-error">
          <Text style={styles.stateText}>{i18nT('quests:components.quests.QuestReviewsModal.ne_udalos_zagruzit_otzyvy_651269a8')}</Text>
          <Pressable
            onPress={() => refetch()}
            style={styles.retryButton}
            accessibilityRole="button"
            accessibilityLabel={i18nT('quests:components.quests.QuestReviewsModal.povtorit_5faeeb55')}
          >
            <Text style={styles.retryText}>{i18nT('quests:components.quests.QuestReviewsModal.povtorit_5faeeb55')}</Text>
          </Pressable>
        </View>
      ) : reviews.length === 0 ? (
        <View style={styles.stateBox} testID="quest-reviews-empty">
          <Text style={styles.stateText}>{i18nT('quests:components.quests.QuestReviewsModal.poka_net_otzyvov_5b24df62')}</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {reviews.map((review) => (
            <ReviewItem key={review.id} questId={questId} review={review} styles={styles} onPhotoPress={openGallery} />
          ))}
        </ScrollView>
      )}
    </QuestModalSheet>
  )

  return (
    <Suspense fallback={reviewsSheet}>
      {visible && gallery ? (
        <FullscreenGallery visible images={gallery.images} initialIndex={gallery.initialIndex} onClose={closeGallery} maxImageSize={640} {...(Platform.OS === 'web' ? { describeFrame: reviewPhotoPosition } : {})} />
      ) : reviewsSheet}
    </Suspense>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    list: {
      width: '100%',
    },
    listContent: {
      gap: 14,
      paddingBottom: 12,
    },
    reviewItem: {
      gap: 10,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: DESIGN_TOKENS.radii.md,
      backgroundColor: colors.backgroundSecondary,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    reviewHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    reviewHeaderText: {
      flex: 1,
      minWidth: 0,
    },
    reviewAuthor: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
    },
    reviewDate: {
      fontSize: 12,
      color: colors.textMuted,
    },
    reviewBlock: {
      gap: 3,
    },
    reviewBlockLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textMuted,
    },
    reviewBlockText: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.text,
    },
    photoRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 2,
    },
    photoTile: {
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    stateBox: {
      paddingVertical: 36,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    },
    stateText: {
      fontSize: 14,
      color: colors.textMuted,
    },
    retryButton: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: DESIGN_TOKENS.radii.sm,
      backgroundColor: colors.primary,
    },
    retryText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textOnPrimary,
    },
  })

export default memo(QuestReviewsModal)
