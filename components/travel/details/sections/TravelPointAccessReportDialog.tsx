// Диалог «Сообщить об изменении доступа» к точке маршрута статьи (#4357).
// Визуал — от формы неточности квеста (`QuestInaccuracyReportModal`, #1480/#1523):
// центрированный лист, шапка с «Закрыть», прокручиваемое тело и закреплённый подвал.
//
// Отправка — только со второго шага: читатель видит, что именно уйдёт, и
// подтверждает. Отмена на любом шаге закрывает диалог без запроса; фокус
// возвращается на действие точки (`returnFocusRef`).

import { useCallback, useEffect, useMemo, useRef, useState, type Ref, type RefObject } from 'react'
import {
  type ViewInstance,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useMutation } from '@tanstack/react-query'

import {
  submitTravelPointAccessReport,
  TRAVEL_POINT_ACCESS_ISSUES,
  TravelPointAccessReportError,
  type TravelPointAccessIssue,
  type TravelPointAccessObservation,
  type TravelPointAccessReportFailure,
} from '@/api/travelPointAccessReports'
import Button from '@/components/ui/Button'
import RadioPressable from '@/components/ui/RadioPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { formatDate, translate as i18nT } from '@/i18n'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { webAccessibilityProps } from '@/utils/webProps'

import {
  OBSERVATION_CHOICES,
  observationDate,
  resolveObservation,
  type ObservationChoice,
} from './travelPointAccessObservation'

const { spacing, radii } = DESIGN_TOKENS
const TITLE_ID = 'travel-point-access-report-title'

type Props = {
  visible: boolean
  travelId: number
  point: { id: number; name: string }
  returnFocusRef: RefObject<HTMLElement | null>
  onClose: () => void
  /** 401 при отправке: сессия истекла — вход с возвратом к этой точке. */
  onLoginRequired: () => void
}

type Step = 'form' | 'confirm' | 'sent'
type FormError = 'incomplete' | 'format' | 'future'

const issueLabel = (issue: TravelPointAccessIssue) => {
  switch (issue) {
    case 'closed':
      return i18nT('travel:components.travel.details.pointAccessReport.issueClosed')
    case 'access_unclear':
      return i18nT('travel:components.travel.details.pointAccessReport.issueAccessUnclear')
    case 'missing_sign':
      return i18nT('travel:components.travel.details.pointAccessReport.issueMissingSign')
  }
}

const choiceLabel = (choice: ObservationChoice) => {
  switch (choice) {
    case 'today':
      return i18nT('travel:components.travel.details.pointAccessReport.whenToday')
    case 'yesterday':
      return i18nT('travel:components.travel.details.pointAccessReport.whenYesterday')
    case 'thisMonth':
      return i18nT('travel:components.travel.details.pointAccessReport.whenThisMonth')
    case 'lastMonth':
      return i18nT('travel:components.travel.details.pointAccessReport.whenLastMonth')
    case 'other':
      return i18nT('travel:components.travel.details.pointAccessReport.whenOther')
  }
}

const formErrorText = (error: FormError) => {
  switch (error) {
    case 'incomplete':
      return i18nT('travel:components.travel.details.pointAccessReport.errorIncomplete')
    case 'format':
      return i18nT('travel:components.travel.details.pointAccessReport.errorDateFormat')
    case 'future':
      return i18nT('travel:components.travel.details.pointAccessReport.errorDateFuture')
  }
}

const failureText = (failure: TravelPointAccessReportFailure) => {
  switch (failure) {
    case 'auth':
      return i18nT('travel:components.travel.details.pointAccessReport.errorAuth')
    case 'not_found':
      return i18nT('travel:components.travel.details.pointAccessReport.errorNotFound')
    case 'rate_limited':
      return i18nT('travel:components.travel.details.pointAccessReport.errorRateLimited')
    case 'invalid':
      return i18nT('travel:components.travel.details.pointAccessReport.errorInvalid')
    case 'network':
      return i18nT('travel:components.travel.details.pointAccessReport.errorNetwork')
    case 'server':
      return i18nT('travel:components.travel.details.pointAccessReport.errorServer')
  }
}

const formatObservation = (observation: TravelPointAccessObservation) =>
  formatDate(
    observationDate(observation),
    observation.precision === 'day' ? { dateStyle: 'long' } : { month: 'long', year: 'numeric' },
  )

export default function TravelPointAccessReportDialog({
  visible,
  travelId,
  point,
  returnFocusRef,
  onClose,
  onLoginRequired,
}: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const sheetRef = useRef<HTMLElement | null>(null)
  const [step, setStep] = useState<Step>('form')
  const [issue, setIssue] = useState<TravelPointAccessIssue | null>(null)
  const [choice, setChoice] = useState<ObservationChoice | null>(null)
  const [custom, setCustom] = useState('')
  const [formError, setFormError] = useState<FormError | null>(null)
  const [observation, setObservation] = useState<TravelPointAccessObservation | null>(null)

  const mutation = useMutation({
    mutationFn: submitTravelPointAccessReport,
    onSuccess: (_result, variables) => {
      // Только факт и тип: без id статьи и точки, даты, ссылки и координат.
      queueAnalyticsEvent('travel_point_access_report_sent', { issue: variables.issue })
      setStep('sent')
    },
  })
  const sending = mutation.isPending
  const failure = mutation.error instanceof TravelPointAccessReportError
    ? mutation.error.kind
    : mutation.error ? 'network' : null

  const handleClose = useCallback(() => {
    if (sending) return
    onClose()
  }, [onClose, sending])

  // Escape закрывает так же, как «Отмена»: без `onEscape` ловушка уводила бы фокус
  // на действие точки, пока диалог ещё открыт (во время отправки он не закрывается).
  // Обработчик стабилен: `onEscape` — зависимость ловушки, и её перезапуск на смене
  // `sending` или `onClose` хозяина вернул бы фокус наружу посреди отправки.
  const closeRef = useRef(handleClose)
  useEffect(() => {
    closeRef.current = handleClose
  }, [handleClose])
  const handleEscape = useCallback(() => closeRef.current(), [])
  useFocusTrap(sheetRef, {
    enabled: visible && Platform.OS === 'web',
    returnFocus: returnFocusRef,
    onEscape: handleEscape,
  })

  const handleReview = useCallback(() => {
    if (!issue || !choice) {
      setFormError('incomplete')
      return
    }
    const result = resolveObservation(choice, custom)
    if (!result.ok) {
      setFormError(result.reason)
      return
    }
    setFormError(null)
    setObservation(result.observation)
    mutation.reset()
    setStep('confirm')
  }, [choice, custom, issue, mutation])

  const handleSend = useCallback(() => {
    if (!issue || !observation || sending) return
    mutation.mutate({ travelId, pointId: point.id, issue, observation })
  }, [issue, mutation, observation, point.id, sending, travelId])

  const radio = (key: string, label: string, checked: boolean, onSelect: () => void, testID: string) => (
    <RadioPressable
      key={key}
      onSelect={onSelect}
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      style={[styles.option, checked && styles.optionChecked]}
      testID={testID}
    >
      <Feather name={checked ? 'check-circle' : 'circle'} size={18} color={checked ? colors.primaryDark : colors.textMuted} />
      <Text style={styles.optionText}>{label}</Text>
    </RadioPressable>
  )

  const body = (() => {
    if (step === 'sent') {
      return (
        <Text style={styles.sent} accessibilityLiveRegion="polite" testID="travel-point-access-report-sent">
          {i18nT('travel:components.travel.details.pointAccessReport.sent')}
        </Text>
      )
    }
    if (step === 'confirm' && issue && observation) {
      return (
        <View style={styles.group} testID="travel-point-access-report-summary">
          <Text style={styles.legend}>{i18nT('travel:components.travel.details.pointAccessReport.confirmTitle')}</Text>
          <Text style={styles.summary}>
            {i18nT('travel:components.travel.details.pointAccessReport.summaryIssue', { value1: issueLabel(issue) })}
          </Text>
          <Text style={styles.summary}>
            {i18nT('travel:components.travel.details.pointAccessReport.summaryWhen', { value1: formatObservation(observation) })}
          </Text>
          <Text style={styles.note}>{i18nT('travel:components.travel.details.pointAccessReport.privacyNote')}</Text>
        </View>
      )
    }
    return (
      <>
        <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={i18nT('travel:components.travel.details.pointAccessReport.issueLegend')}>
          <Text style={styles.legend}>{i18nT('travel:components.travel.details.pointAccessReport.issueLegend')}</Text>
          {TRAVEL_POINT_ACCESS_ISSUES.map((value) =>
            radio(value, issueLabel(value), issue === value, () => setIssue(value), `travel-point-access-issue-${value}`))}
        </View>
        <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={i18nT('travel:components.travel.details.pointAccessReport.whenLegend')}>
          <Text style={styles.legend}>{i18nT('travel:components.travel.details.pointAccessReport.whenLegend')}</Text>
          {OBSERVATION_CHOICES.map((value) =>
            radio(value, choiceLabel(value), choice === value, () => setChoice(value), `travel-point-access-when-${value}`))}
          {choice === 'other' ? (
            <TextInput
              style={styles.input}
              value={custom}
              onChangeText={setCustom}
              placeholder={i18nT('travel:components.travel.details.pointAccessReport.customPlaceholder')}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel={i18nT('travel:components.travel.details.pointAccessReport.customLabel')}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={10}
              keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
              testID="travel-point-access-custom-date"
            />
          ) : null}
        </View>
      </>
    )
  })()

  const errorText = step === 'form'
    ? (formError ? formErrorText(formError) : null)
    : step === 'confirm' && failure ? failureText(failure) : null

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoider}
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
      >
        <View style={styles.overlay}>
          <Pressable
            style={[StyleSheet.absoluteFill, styles.backdrop]}
            onPress={handleClose}
            accessible={false}
            testID="travel-point-access-report-backdrop"
          />
          <View
            ref={sheetRef as unknown as Ref<ViewInstance>}
            style={styles.sheet}
            accessibilityViewIsModal
            testID="travel-point-access-report-dialog"
            {...Platform.select({
              web: webAccessibilityProps({ role: 'dialog', 'aria-modal': true, 'aria-labelledby': TITLE_ID }),
            })}
          >
            <View style={styles.header}>
              <Text
                style={styles.title}
                accessibilityRole="header"
                nativeID={TITLE_ID}
                {...Platform.select({ web: webAccessibilityProps({ id: TITLE_ID }) })}
              >
                {i18nT('travel:components.travel.details.pointAccessReport.title')}
              </Text>
              <Pressable
                onPress={handleClose}
                disabled={sending}
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel={i18nT('common:action.close')}
                testID="travel-point-access-report-close"
              >
                <Feather name="x" size={20} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.scroll}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.body}
            >
              <Text style={styles.pointLine} numberOfLines={2}>
                {i18nT('travel:components.travel.details.pointAccessReport.pointLine', { value1: point.name })}
              </Text>
              {body}
            </ScrollView>

            <View style={styles.footer}>
              {errorText ? (
                <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="travel-point-access-report-error">
                  {errorText}
                </Text>
              ) : null}
              <View style={styles.actions}>
                {step === 'sent' ? (
                  <Button
                    label={i18nT('common:action.close')}
                    onPress={handleClose}
                    variant="primary"
                    size="md"
                    testID="travel-point-access-report-done"
                  />
                ) : (
                  <>
                    <Button
                      label={step === 'confirm'
                        ? i18nT('travel:components.travel.details.pointAccessReport.back')
                        : i18nT('common:action.cancel')}
                      onPress={step === 'confirm' ? () => setStep('form') : handleClose}
                      variant="ghost"
                      size="md"
                      disabled={sending}
                      testID={step === 'confirm' ? 'travel-point-access-report-back' : 'travel-point-access-report-cancel'}
                    />
                    {step === 'confirm' && failure === 'auth' ? (
                      <Button
                        label={i18nT('travel:components.travel.details.pointAccessReport.login')}
                        onPress={onLoginRequired}
                        variant="primary"
                        size="md"
                        testID="travel-point-access-report-login"
                      />
                    ) : step === 'confirm' ? (
                      <Button
                        label={i18nT('travel:components.travel.details.pointAccessReport.send')}
                        onPress={handleSend}
                        variant="primary"
                        size="md"
                        loading={sending}
                        disabled={sending || failure === 'not_found'}
                        testID="travel-point-access-report-send"
                      />
                    ) : (
                      <Button
                        label={i18nT('travel:components.travel.details.pointAccessReport.review')}
                        onPress={handleReview}
                        variant="primary"
                        size="md"
                        testID="travel-point-access-report-review"
                      />
                    )}
                  </>
                )}
              </View>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    keyboardAvoider: {
      flex: 1,
    },
    overlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.md,
    },
    backdrop: {
      backgroundColor: colors.overlay,
    },
    // Метрики шита — как у формы неточности квеста.
    sheet: {
      width: '100%',
      maxWidth: 520,
      maxHeight: '85%',
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    title: {
      flex: 1,
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
    },
    closeButton: {
      width: 44,
      height: 44,
      minWidth: 44,
      minHeight: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.backgroundSecondary,
    },
    scroll: {
      flexShrink: 1,
    },
    body: {
      padding: spacing.md,
      gap: spacing.md,
    },
    pointLine: {
      fontSize: 13,
      color: colors.textMuted,
    },
    group: {
      gap: spacing.xs,
    },
    legend: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.text,
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 44,
      paddingHorizontal: spacing.sm,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
    },
    optionChecked: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    optionText: {
      flex: 1,
      fontSize: 15,
      color: colors.text,
    },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
      minHeight: 44,
      color: colors.text,
      backgroundColor: colors.background,
    },
    summary: {
      fontSize: 15,
      color: colors.text,
    },
    note: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textMuted,
    },
    sent: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.text,
    },
    footer: {
      padding: spacing.md,
      gap: spacing.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    error: {
      color: colors.danger,
      fontSize: 13,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
  })
