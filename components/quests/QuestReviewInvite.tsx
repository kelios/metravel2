// Второй вход в отзыв о квесте (#1795).
//
// До этого форма отзыва жила ТОЛЬКО на экране финала и только в момент
// прохождения: игрок в этот момент обычно уже закрывает телефон, поэтому на 177
// квестов и 22 прохождения не пришло ни одного отзыва. Вход живёт рядом с
// бейджем «Пройден» на странице квеста и открывает ту же самую форму
// (`QuestReviewSection`) в модальном окне — новый транспорт не заводим.
//
// #2148: у входа два представления — кнопка рядом с бейджем (desktop) и пункт
// «⋯» строки экрана (телефон). Поэтому состояние вынесено в хук: страница держит
// ОДИН экземпляр и отдаёт его кнопке, пункту, статусу фото и окну; окно
// рендерится один раз.

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import QuestModalSheet from '@/components/quests/QuestModalSheet'
import KeyboardFormScrollView from '@/components/ui/KeyboardFormScrollView'
import QuestReviewSection from '@/components/quests/QuestReviewSection'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope'
import { useQuestReview } from '@/hooks/useQuestReview'
import { useQuestReviewPhotoUpload } from '@/hooks/useQuestReviewPhotoUpload'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { trackQuestReviewPromptClick } from '@/utils/questReviewAnalytics'
import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import { questReviewDraftStorage, validQuestReviewTarget } from '@/utils/questReviewDraftStorage'

type InviteArgs = {
  /** Строковый quest_id (слаг) — он же уходит в аналитику. */
  questId: string
  /** Числовой PK квеста: без него отзыв адресовать некуда. */
  questNumericId?: number
  cityId?: string
  /** Квест пройден текущим пользователем: только ему вход и нужен. */
  enabled: boolean
}

export type QuestReviewInvite = {
  questId: string
  questNumericId?: number
  cityId?: string
  /**
   * Вход показывается: квест пройден, отзыва нет и префилл не грузится. Пока
   * префилл грузится (в том числе на фоновом refetch), входом не мигаем.
   */
  canInvite: boolean
  open: () => void
  /** Distinct local read-only recovery, never a submission invitation. */
  canReopenDraft: boolean
  reopenDraft: () => void
  draftOnly: boolean
  draftViewVersion: number
  /** Незавершённая загрузка фото отзыва (#2150); `null` — показывать нечего. */
  photoStatus: { label: string; isActive: boolean } | null
  reopen: () => void
  /** Окно смонтировано (его открывали) и видно ли оно сейчас. */
  opened: boolean
  visible: boolean
  close: () => void
}

export function useQuestReviewInvite({ questId, questNumericId, cityId, enabled }: InviteArgs): QuestReviewInvite {
  const owner = useQueryOwner()
  const activation = useCommittedSettingsOwnerScope(owner, JSON.stringify(['questReviewInvite', questNumericId, questId, enabled]))
  const [visibleLease, setVisibleLease] = useState<typeof activation | null>(null)
  const visible = visibleLease === activation
  // Форма живёт отдельно от входа: после отправки отзыв появляется в кэше, и
  // общий гейт `review` снял бы открытое окно вместе с экраном «Спасибо за
  // отзыв» и с загрузкой прикреплённых фото (она стартует уже ПОСЛЕ сохранения).
  const [openedLease, setOpenedLease] = useState<typeof activation | null>(null)
  const opened = openedLease === activation
  const [draftOnlyLease, setDraftOnlyLease] = useState<typeof activation | null>(null)
  const draftOnly = draftOnlyLease === activation
  const [draftViewVersion, setDraftViewVersion] = useState(0)
  const reopenGeneration = useRef(0)
  const [presence, setPresence] = useState<{ lease: typeof activation; revision: string } | null>(null)
  const active = enabled && !!questNumericId && !!activation.getScope()

  // Тот же ключ react-query, что и у формы: повторного запроса не будет.
  const { review, isLoading, hasLoadError } = useQuestReview({
    questId: questNumericId,
    questSlug: questId,
    cityId,
    enabled: active,
  })

  const open = useCallback(() => {
    if (!active || !activation.getScope()) return
    reopenGeneration.current++
    setDraftOnlyLease(null)
    trackQuestReviewPromptClick({ questId, cityId, source: 'quest_page' })
    setOpenedLease(activation)
    setVisibleLease(activation)
  }, [active, activation, cityId, questId])

  const close = useCallback(() => {
    if (!activation.getScope()) return
    reopenGeneration.current++
    setPresence(null)
    setVisibleLease(previous => previous === activation ? null : previous)
  }, [activation])

  // Окно закрыли посреди загрузки фото (#2150): отзыв уже есть, входа больше
  // нет, а очередь продолжается — статус возвращает в окно.
  const photoUpload = useQuestReviewPhotoUpload(review?.id)
  const reopen = useCallback(() => {
    if (!active || !activation.getScope()) return
    reopenGeneration.current++
    setDraftOnlyLease(null)
    setOpenedLease(activation)
    setVisibleLease(activation)
  }, [active, activation])

  const showPhotoStatus =
    active && !!review && !visible && photoUpload.total > 0 && photoUpload.uploaded < photoUpload.total
  const canInvite = active && !isLoading && !hasLoadError && !review
  // Read only the durable owner+quest envelope on entry and every close.
  // Do not keep text in this header or infer a draft from a previous lease.
  useEffect(() => {
    setPresence(null)
    const scope = activation.getScope()
    if (!active || visible || !scope || !validQuestReviewTarget(questNumericId)) return
    let retired = false
    const current = () => !retired && scope.isCurrent()
    void questReviewDraftStorage.read({ owner: scope.owner, current }, questNumericId).then(({ draft }) => {
      if (!current()) return
      if (draft && (draft.rating > 0 || draft.liked || draft.disliked)) setPresence({ lease: activation, revision: draft.revision })
    }, () => {})
    return () => { retired = true }
  }, [active, activation, visible, questNumericId])
  const canReopenDraft = active && !visible && !canInvite && presence?.lease === activation
  const reopenDraft = useCallback(() => {
    const scope = activation.getScope()
    if (!canReopenDraft || !scope || !presence || presence.lease !== activation || !validQuestReviewTarget(questNumericId)) return
    // Revalidate at click: another tab may have removed or replaced the draft
    // since the durable-presence snapshot. Only the exact current revision can
    // open this read-only recovery; old owner/quest leases cannot publish.
    const generation = ++reopenGeneration.current
    const current = () => scope.isCurrent() && reopenGeneration.current === generation
    void questReviewDraftStorage.read({ owner: scope.owner, current }, questNumericId).then(({ draft }) => {
      if (!current()) return
      if (!draft || !(draft.rating > 0 || draft.liked || draft.disliked)) { setPresence(null); return }
      if (draft.revision !== presence.revision) { setPresence({ lease: activation, revision: draft.revision }); return }
      setDraftOnlyLease(activation)
      setDraftViewVersion(generation)
      setOpenedLease(activation)
      setVisibleLease(activation)
    }, () => { if (current()) setPresence(null) })
  }, [activation, canReopenDraft, presence, questNumericId])

  // Один объект на состояние: страница кладёт его в зависимости слотов.
  return useMemo(
    () => ({
      questId,
      questNumericId,
      cityId,
      canInvite,
      open,
      canReopenDraft,
      reopenDraft,
      draftOnly,
      draftViewVersion,
      photoStatus: showPhotoStatus
        ? {
            label: i18nT('quests:components.quests.QuestReviewInvite.photoStatus', {
              value1: formatInteger(photoUpload.uploaded),
              value2: formatInteger(photoUpload.total),
            }),
            isActive: photoUpload.isActive,
          }
        : null,
      reopen,
      opened: active && opened,
      visible: active && visible,
      close,
    }),
    [
      active,
      canInvite,
      canReopenDraft,
      draftOnly,
      draftViewVersion,
      reopenDraft,
      cityId,
      close,
      open,
      opened,
      photoUpload.isActive,
      photoUpload.total,
      photoUpload.uploaded,
      questId,
      questNumericId,
      reopen,
      showPhotoStatus,
      visible,
    ],
  )
}

type PartProps = { invite: QuestReviewInvite; testID?: string }

/** Кнопка-вход рядом с бейджем «Пройден» (desktop и экран согласия). */
export const QuestReviewInviteButton = memo(function QuestReviewInviteButton({
  invite,
  testID = 'quest-review-invite',
}: PartProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  if (!invite.canInvite) return null
  const ctaLabel = i18nT('quests:components.quests.QuestReviewInvite.cta')
  return (
    <Pressable
      onPress={invite.open}
      style={styles.cta}
      accessibilityRole="button"
      accessibilityLabel={ctaLabel}
      testID={testID}
    >
      <Feather name="star" size={14} color={colors.primaryDark} />
      <Text style={styles.ctaText}>{ctaLabel}</Text>
    </Pressable>
  )
})

/** A separate recovery affordance on both completed-quest layouts. */
export const QuestReviewDraftReopen = memo(function QuestReviewDraftReopen({
  invite,
  testID = 'quest-review-invite',
}: PartProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  if (!invite.canReopenDraft) return null
  const label = i18nT('quests:components.quests.QuestReviewSection.draftReopen')
  return (
    <Pressable onPress={invite.reopenDraft} style={styles.cta} accessibilityRole="button" accessibilityLabel={label} testID={`${testID}-draft-reopen`}>
      <Feather name="file-text" size={14} color={colors.primaryDark} />
      <Text style={styles.ctaText}>{label}</Text>
    </Pressable>
  )
})

/** Статус незавершённой загрузки фото отзыва — возвращает в окно. */
export const QuestReviewPhotoStatus = memo(function QuestReviewPhotoStatus({
  invite,
  testID = 'quest-review-invite',
}: PartProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const status = invite.photoStatus
  if (!status) return null
  return (
    <Pressable
      onPress={invite.reopen}
      style={styles.cta}
      accessibilityRole="button"
      accessibilityLabel={status.label}
      testID={`${testID}-photo-status`}
    >
      <Feather
        name={status.isActive ? 'upload-cloud' : 'alert-circle'}
        size={14}
        color={status.isActive ? colors.primaryDark : colors.danger}
      />
      <Text style={styles.ctaText}>{status.label}</Text>
    </Pressable>
  )
})

/** Окно с той же формой отзыва, что на финале. Рендерится на странице один раз. */
export const QuestReviewInviteModal = memo(function QuestReviewInviteModal({
  invite,
  testID = 'quest-review-invite',
}: PartProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  // Гейт входа на открытое окно НЕ распространяется — иначе форма закрывалась
  // бы прямо во время набора.
  if (!invite.opened || !invite.questNumericId) return null
  return (
    <QuestModalSheet
      visible={invite.visible}
      onClose={invite.close}
      animationType="slide"
      statusBarTranslucent
      title={i18nT(invite.draftOnly ? 'quests:components.quests.QuestReviewSection.draftReopen' : 'quests:components.quests.QuestReviewInvite.modalTitle')}
      closeLabel={i18nT('quests:components.quests.QuestReviewInvite.close')}
      overlayLabel={i18nT('quests:components.quests.QuestReviewInvite.overlayClose')}
      testID={`${testID}-modal`}
      closeTestID={`${testID}-close`}
    >
      <KeyboardFormScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
        <QuestReviewSection
          key={invite.draftOnly ? `draft-only-${invite.draftViewVersion}` : 'review'}
          readOnlyDraft={invite.draftOnly}
          questId={invite.questId}
          questNumericId={invite.questNumericId}
          cityId={invite.cityId}
          testID={`${testID}-form`}
        />
      </KeyboardFormScrollView>
    </QuestModalSheet>
  )
})

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 4,
      paddingHorizontal: DESIGN_TOKENS.spacing.sm,
      borderRadius: DESIGN_TOKENS.radii.pill,
      borderWidth: 1,
      borderColor: colors.primaryDark,
      backgroundColor: 'transparent',
    },
    ctaText: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      fontWeight: '600',
      color: colors.primaryDark,
    },
    body: {
      width: '100%',
    },
    bodyContent: {
      paddingBottom: DESIGN_TOKENS.spacing.sm,
    },
  })
