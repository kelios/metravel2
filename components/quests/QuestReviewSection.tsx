import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native'

import Button from '@/components/ui/Button'
import StarRating from '@/components/ui/StarRating'
import QuestReviewPhotoPicker, {
  type QuestReviewPhotoDraft,
} from '@/components/quests/QuestReviewPhotoPicker'
import QuestReviewPhotoUploadList from '@/components/quests/QuestReviewPhotoUploadList'
import { type QuestRating } from '@/api/questRating'
import type { QuestReviewDraft } from '@/utils/questReviewDraftStorage'
import { useRequireAuth } from '@/hooks/useRequireAuth'
import { useThemedColors } from '@/hooks/useTheme'
import { useQuestReview } from '@/hooks/useQuestReview'
import { useQuestReviewDraft } from '@/hooks/useQuestReviewDraft'
import { useQuestReviewPhotoUpload } from '@/hooks/useQuestReviewPhotoUpload'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'
import { translate as i18nT } from '@/i18n'


type Props = {
  questId: string
  questNumericId: number | undefined
  /** Город квеста — уходит в событие аналитики вместе с отзывом. */
  cityId?: string
  testID?: string
  /** Existing or unknown server review: recover local text, never submit. */
  readOnlyDraft?: boolean
}

const clampRating = (value: number): QuestRating =>
  Math.max(1, Math.min(5, Math.round(value))) as QuestRating

function QuestReviewSection({
  questId,
  questNumericId,
  cityId,
  testID = 'quest-review-section',
  readOnlyDraft = false,
}: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { isAuthenticated, authReady, requireAuth } = useRequireAuth({ intent: 'rate' })

  const {
    review,
    submittedReview,
    isLoading,
    hasLoadError,
    isSubmitting,
    isSubmitted,
    hasError,
    retryRead,
    submit,
  } = useQuestReview({
    questId: questNumericId,
    questSlug: questId,
    cityId,
    enabled: !!questNumericId && !readOnlyDraft,
  })

  const draft = useQuestReviewDraft(questNumericId, questId)
  const { rating, liked, disliked } = draft.value
  const [photos, setPhotos] = useState<QuestReviewPhotoDraft[]>([])
  const photosRef = useRef<QuestReviewPhotoDraft[]>([])
  const photoSelectionClosed = useRef(false)
  const acceptedPhotos = useRef<{ reviewId: number; input: QuestReviewDraft; items: QuestReviewPhotoDraft[] } | null>(null)
  const changePhotos = (next: QuestReviewPhotoDraft[]) => {
    if (readOnlyDraft || !draft.canUseEphemeralSelection() || photoSelectionClosed.current) return
    photosRef.current = next
    setPhotos(next)
  }

  // Очередь фото адресуется PK отзыва и живёт вне компонента (#2150): окно
  // отзыва, открытое заново, и финал показывают одну и ту же загрузку.
  const photoUpload = useQuestReviewPhotoUpload(readOnlyDraft ? undefined : submittedReview?.id ?? review?.id)
  const { uploadAll: uploadPhotos } = photoUpload

  // Загрузка стартует ровно один раз и только после подтверждённого сервером
  // сохранения: до этого нет `id`, по которому адресуется фото. Ref нужен
  // потому, что эффект переживает ре-рендеры экрана финала.
  const photoUploadStartedRef = useRef(false)
  const isCurrentReceipt = draft.isCurrentReceipt
  useEffect(() => {
    const accepted = acceptedPhotos.current
    if (readOnlyDraft || !submittedReview || !accepted || accepted.reviewId !== submittedReview.id || !accepted.items.length ||
      photoUploadStartedRef.current || !isCurrentReceipt(submittedReview, accepted.input)) return
    photoUploadStartedRef.current = true
    uploadPhotos(submittedReview.id, accepted.items, { questId, cityId })
  }, [cityId, isCurrentReceipt, questId, readOnlyDraft, submittedReview, uploadPhotos])

  const effectiveRating = rating || review?.rating || 0
  const alreadyReviewed = !!review && !isSubmitted
  // Благодарим только за подтверждённое сервером сохранение. Здесь была
  // оптимистичная ветка «оценка выставлена и нажата отправка»: её писали, пока
  // эндпоинт отзывов ждали от бэка (#487). Эндпоинт вышел, и с ним ветка стала
  // означать «Спасибо за отзыв» поверх упавшего запроса — отзыва нет, а игрок
  // уверен, что оставил его (#1486).
  const showSuccess = alreadyReviewed || isSubmitted
  useLayoutEffect(() => {
    photoSelectionClosed.current = readOnlyDraft || showSuccess || isSubmitting
  }, [readOnlyDraft, showSuccess, isSubmitting, hasError])

  // Оценка обязательна (BE: rating 1..5, NOT NULL). Тексты — опциональны.
  const prefillUnavailable = isLoading || hasLoadError
  const canSubmit = !readOnlyDraft && effectiveRating > 0 && !prefillUnavailable && draft.ready
  const draftUnavailable = isAuthenticated && !draft.ready

  // Звезда — часть черновика формы. Единственная запись оценки происходит
  // атомарно вместе с текстом по кнопке «Отправить отзыв» (#1578).
  const handleRate = (value: number) => {
    if (readOnlyDraft) return
    if (!isAuthenticated) {
      requireAuth()
      return
    }
    const next = clampRating(value)
    draft.edit({ rating: next })
  }

  const handleSubmit = () => {
    if (readOnlyDraft) return
    if (!isAuthenticated) {
      requireAuth()
      return
    }
    if (!questNumericId || !canSubmit || prefillUnavailable || isSubmitting) return
    submit({ rating: effectiveRating, liked: liked.trim(), disliked: disliked.trim() }, input => {
      const confirmDraft = draft.prepareSubmission(input)
      if (!confirmDraft || !draft.canUseEphemeralSelection()) return null
      // Only the actually accepted submission may bind the ephemeral photos.
      // A late picker completion cannot attach a new file to an in-flight POST.
      const items = [...photosRef.current]
      photoSelectionClosed.current = true
      return record => {
        if (!draft.isCurrentReceipt(record, input)) return
        acceptedPhotos.current = { reviewId: record.id, input, items }
        confirmDraft(record)
      }
    })
  }

  const draftControls = (
    <>
      {draft.restored && !showSuccess && <Text style={styles.noteText} testID={`${testID}-draft-restored`}
        accessibilityLiveRegion="polite">{i18nT('quests:components.quests.QuestReviewSection.draftRestored')}</Text>}
      {draft.warning && <Text style={styles.errorText} testID={`${testID}-draft-warning`}
        accessibilityLiveRegion="polite">{i18nT('quests:components.quests.QuestReviewSection.draftUnavailable')}</Text>}
      {draft.hasDraft && <Button variant="outline" size="sm" label={i18nT('quests:components.quests.QuestReviewSection.discardDraft')}
        disabled={isSubmitting} onPress={() => {
          if (draft.discard()) { photosRef.current = []; setPhotos([]) }
        }} testID={`${testID}-discard-draft`} />}
    </>
  )

  const retainedDraftContent = draft.hasDraft ? (
    <View style={styles.field} testID={`${testID}-retained-draft`}>
      <Text style={styles.fieldLabel}>{i18nT('quests:components.quests.QuestReviewSection.vasha_otsenka_8c70d246')}: {rating || '—'}</Text>
      <Text style={styles.fieldLabel}>{i18nT('quests:components.quests.QuestReviewSection.chto_ponravilos_b836e082')}</Text>
      <Text style={styles.noteText} selectable>{liked}</Text>
      <Text style={styles.fieldLabel}>{i18nT('quests:components.quests.QuestReviewSection.chto_ne_ponravilos_chto_uluchshit_d5e68794')}</Text>
      <Text style={styles.noteText} selectable>{disliked}</Text>
    </View>
  ) : null
  // Recovery is never a review submission flow, even if a concurrent read
  // later proves absence. Close and enter the ordinary gated invite to submit.
  if (readOnlyDraft || (showSuccess && !draft.ready)) {
    return (
      <View style={styles.container} testID={testID} nativeID="quest-review-section">
        <Text style={styles.title}>{i18nT('quests:components.quests.QuestReviewSection.draftReopen')}</Text>
        {!draft.ready ? <Text style={styles.noteText} testID={`${testID}-draft-loading`} accessibilityLiveRegion="polite">
          {i18nT('quests:components.quests.QuestReviewSection.draftLoading')}
        </Text> : <>
          {readOnlyDraft && retainedDraftContent}
          {draftControls}
        </>}
      </View>
    )
  }

  if (showSuccess) {
    // An authoritative read may discover a review after an uncertain POST,
    // or a different device may already have saved one. Never present that as
    // confirmation of this draft; leave the draft/ephemeral media accessible
    // for explicit discard, and never auto-upsert or attach new photos.
    const retainedDraft = alreadyReviewed && (hasError || draft.hasDraft || draft.warning)
    return (
      <View style={styles.container} testID={testID} nativeID="quest-review-section">
        <Text style={styles.title}>{i18nT('quests:components.quests.QuestReviewSection.vash_otzyv_o_kveste_f0ff8a03')}</Text>
        <View style={styles.successBox}>
          <Text style={retainedDraft ? styles.noteText : styles.successText} testID={retainedDraft ? `${testID}-existing-draft` : undefined}>
            {i18nT(retainedDraft ? 'quests:components.quests.QuestReviewSection.draftExistingReview' : 'quests:components.quests.QuestReviewSection.spasibo_za_otzyv_af1c9931')}
          </Text>
        </View>

        {retainedDraft && retainedDraftContent}
        {retainedDraft && photos.length > 0 && <QuestReviewPhotoPicker value={photos} onChange={changePhotos} disabled testID={`${testID}-retained-photos`} />}
        {draftControls}
        {/* Фото продолжают грузиться уже после того, как отзыв сохранён:
            статусы обязаны жить здесь, иначе они исчезнут вместе с формой и
            игрок решит, что снимки потерялись. */}
        <QuestReviewPhotoUploadList
          items={photoUpload.items}
          uploaded={photoUpload.uploaded}
          total={photoUpload.total}
          isActive={photoUpload.isActive}
          onRetry={photoUpload.retry}
          testID={`${testID}-photo-upload`}
        />

        {/* Модерация задерживает показ: без этой строки задержка читается как
            потеря файла (сервер к тому же снимает `moderation` при загрузке). */}
        {!photoUpload.isActive && photoUpload.hasUploaded && (
          <Text style={styles.noteText} testID={`${testID}-photo-moderation`}>
            {i18nT('quests:components.quests.QuestReviewSection.photoModerationNote')}
          </Text>
        )}
      </View>
    )
  }

  return (
    <View style={styles.container} testID={testID} nativeID="quest-review-section">
      <Text style={styles.title}>{i18nT('quests:components.quests.QuestReviewSection.otzyv_o_kveste_c6c8ceb5')}</Text>
      <Text style={styles.subtitle}>
        {i18nT('quests:components.quests.QuestReviewSection.otsenka_uchityvaetsya_v_obschem_reytinge_kve_28482d13')}</Text>

      {draftControls}
      <View style={styles.starsRow}>
        <Text style={styles.fieldLabel}>{i18nT('quests:components.quests.QuestReviewSection.vasha_otsenka_8c70d246')}</Text>
        <StarRating
          rating={effectiveRating}
          userRating={effectiveRating}
          // Гость тоже должен иметь доступный вход в auth-flow: тап по звезде
          // вызывает handleRate -> requireAuth, но не меняет локальный рейтинг.
          interactive
          onRate={handleRate}
          disabled={!authReady || prefillUnavailable || isSubmitting || draftUnavailable}
          size="large"
          showValue={false}
          showCount={false}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.fieldLabel}>{i18nT('quests:components.quests.QuestReviewSection.chto_ponravilos_b836e082')}</Text>
        <TextInput
          style={styles.input}
          value={liked}
          onChangeText={value => draft.edit({ liked: value })}
          multiline
          numberOfLines={3}
          editable={draft.ready && isAuthenticated && !prefillUnavailable && !isSubmitting}
          placeholder={i18nT('quests:components.quests.QuestReviewSection.rasskazhite_chto_bylo_interesno_472acf46')}
          placeholderTextColor={colors.textMuted}
          textAlignVertical="top"
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.fieldLabel}>{i18nT('quests:components.quests.QuestReviewSection.chto_ne_ponravilos_chto_uluchshit_d5e68794')}</Text>
        <TextInput
          style={styles.input}
          value={disliked}
          onChangeText={value => draft.edit({ disliked: value })}
          multiline
          numberOfLines={3}
          editable={draft.ready && isAuthenticated && !prefillUnavailable && !isSubmitting}
          placeholder={i18nT('quests:components.quests.QuestReviewSection.chto_mozhno_sdelat_luchshe_2a40e215')}
          placeholderTextColor={colors.textMuted}
          textAlignVertical="top"
        />
      </View>

      <QuestReviewPhotoPicker
        value={draft.ready ? photos : []}
        onChange={changePhotos}
        disabled={prefillUnavailable || isSubmitting || !draft.ready}
        testID={`${testID}-photos`}
      />

      {hasError && (
        // Сообщение появляется после асинхронной отправки, поэтому объявляется
        // так же, как остальные ошибки форм проекта
        // (`components/forms/FormFieldWithValidation.tsx`): без live-region
        // экранный диктор не сообщит о провале, а кнопка просто выйдет из
        // loading — игрок решит, что отзыв ушёл.
        <Text
          style={styles.errorText}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID={`${testID}-error`}
        >
          {i18nT('errorsStatic:api.misc.sendFailed')}
        </Text>
      )}

      {hasLoadError && (
        <View style={styles.field}>
          <Text style={styles.errorText} testID={`${testID}-load-error`}>
            {i18nT('quests:components.quests.QuestReviewsModal.ne_udalos_zagruzit_otzyvy_651269a8')}
          </Text>
          <Button variant="outline" size="sm" label={i18nT('sharedStatic:errors.retry')} onPress={retryRead}
            disabled={isSubmitting} testID={`${testID}-retry-read`} />
        </View>
      )}

      <Button
        variant="primary"
        label={i18nT('quests:components.quests.QuestReviewSection.otpravit_otzyv_fe6d43a0')}
        onPress={handleSubmit}
        disabled={!canSubmit}
        loading={isSubmitting}
        accessibilityLabel={i18nT('quests:components.quests.QuestReviewSection.otpravit_otzyv_fe6d43a0')}
        testID={`${testID}-submit`}
        style={styles.submitButton}
      />
    </View>
  )
}

const createStyles = (colors: any) =>
  StyleSheet.create({
    container: {
      width: '100%',
      marginTop: 20,
      backgroundColor: colors.surface,
      borderRadius: DESIGN_TOKENS.radii.md,
      padding: Platform.select({ default: 16, web: 20 }),
      borderWidth: 1,
      borderColor: colors.borderLight,
      gap: 14,
    },
    title: {
      fontSize: 18,
      fontWeight: '600',
      color: colors.text,
    },
    subtitle: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textMuted,
    },
    starsRow: {
      gap: 8,
    },
    field: {
      gap: 6,
    },
    fieldLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textMuted,
    },
    input: {
      minHeight: 72,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: DESIGN_TOKENS.radii.sm,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.text,
      backgroundColor: colors.backgroundSecondary,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
    },
    submitButton: {
      alignSelf: 'flex-start',
    },
    errorText: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.error,
    },
    noteText: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textMuted,
    },
    successBox: {
      paddingVertical: 16,
      paddingHorizontal: 14,
      borderRadius: DESIGN_TOKENS.radii.sm,
      backgroundColor: colors.backgroundSecondary,
      alignItems: 'center',
    },
    successText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.success,
    },
  })

// Retire the entire unsent draft and its pending review response on identity
// or target change, rather than relabelling an A file as B's fresh selection.
function QuestReviewSectionScope(props: Props) {
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope)
  return <QuestReviewSection key={JSON.stringify([sessionKey, props.questNumericId, props.questId])} {...props} />
}

export default memo(QuestReviewSectionScope)
