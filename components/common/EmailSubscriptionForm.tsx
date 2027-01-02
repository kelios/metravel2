import { memo, useCallback, useLayoutEffect, useId, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Platform, StyleSheet, Text, TextInput, View, type ViewInstance } from 'react-native'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Feather from '@expo/vector-icons/Feather'
import { Link } from 'expo-router'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useResponsive } from '@/hooks/useResponsive'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { ResponsiveContainer } from '@/components/layout'
import Button from '@/components/ui/Button'
import ConsentCheckbox from '@/components/legal/ConsentCheckbox'
import { subscribeEmail, type SubscribeSource } from '@/api/misc'
import {
  fetchEmailSubscriptionStatus,
  NotSubscribedError,
  sendQuestToEmail,
  type EmailSubscriptionStatus,
} from '@/api/emailSubscription'
import { queryKeys } from '@/api/queryKeys'
import { useAuth } from '@/context/AuthContext'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { EMAIL_SUBSCRIPTION_CONSENT, recordActionConsent } from '@/utils/actionConsent'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark } from '@/utils/authTokenStore'
import { isAuthTransitionBlocked } from '@/utils/authTransition'
import { webAccessibilityProps } from '@/utils/webProps'
import { translate as i18nT } from '@/i18n'


export type NativeInputGroupHandlers = {
  onFocus: (group: ViewInstance) => void
  onLayout: (group: ViewInstance) => void
  onBlur: (group: ViewInstance) => void
}

interface EmailSubscriptionFormProps {
  nativeInputGroup?: NativeInputGroupHandlers
  source: SubscribeSource
  /**
   * Канонический абсолютный адрес страницы, где стоит форма (тот же, что в
   * `<link rel="canonical">`). По нему сервер выбирает квест/маршрут для письма.
   * Обязателен на всех платформах (#2124): раньше форма угадывала адрес из
   * `window.location` и только на web, и в приложении `page_url` терялся.
   * `null` — адрес неизвестен: лучше не отправить ничего, чем неверный адрес.
   */
  pageUrl: string | null
  title?: string
  subtitle?: string
  /**
   * The parent guarantees that this form is absent from static HTML and mounts
   * only after hydration. This lets responsive styles use the live viewport on
   * their first visible render instead of briefly drawing the width-0 layout.
   */
  clientOnly?: boolean
  /**
   * #2318: вошедшему пользователю, чей email аккаунта уже подписан, вместо формы
   * показывается одна кнопка «Прислать на почту» — квест со страницы `pageUrl`
   * уходит на email аккаунта. Гостю и неподписанному — прежняя форма подписки.
   */
  accountDelivery?: boolean
}

// Быстрый клиентский гейт: ловит основную массу опечаток без запроса. Он
// заведомо слабее валидатора Django (например `a@b..c` проходит), поэтому 400 от
// бэкенда достижим. Сообщения бэкенда приходят по-английски — на локаль их
// переводит localizeBackendFieldError в utils/errorHelpers.ts.
// Отказ по регулярке и отказ по 400 берут ОДИН ключ: пользователю не должно быть
// видно, кто именно забраковал адрес, а две копии одной строки разъезжаются.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Минимальная ширина колонки с текстом обещания. Блок встраивается и в узкие
// колонки (сценарий квеста, деталь маршрута), где вьюпорт desktop, а места в
// строку нет: без минимума заголовок схлопывается до нечитаемых ~140dp. Вместе
// с flexWrap на карточке это уводит форму на вторую строку вместо сжатия текста.
const TEXT_MIN_WIDTH = 260

function EmailSubscriptionForm(props: EmailSubscriptionFormProps) {
  const { isAuthenticated, userId } = useAuth()
  const ownerId = isAuthenticated && userId ? userId : null
  const accountStatusKey = queryKeys.emailSubscriptionStatus(ownerId)
  const accountStatusEnabled = Boolean(props.accountDelivery && ownerId)
  const accountStatusQuery = useQuery({
    queryKey: accountStatusKey,
    queryFn: fetchEmailSubscriptionStatus,
    enabled: accountStatusEnabled,
    staleTime: 5 * 60_000,
    retry: false,
  })
  const account = accountStatusEnabled ? accountStatusQuery.data : undefined
  // Reset the whole form atomically for a new owner or prefilled account address.
  // Never key by the editable email; remounting on every keystroke loses focus.
  return <ScopedEmailSubscriptionForm
    key={JSON.stringify([ownerId, account?.email ?? null])}
    {...props}
    ownerId={ownerId}
    account={account}
    accountStatusPending={accountStatusEnabled && accountStatusQuery.isPending && !accountStatusQuery.isPaused}
    accountStatusPaused={accountStatusEnabled && !account && accountStatusQuery.isPaused}
    accountStatusFailed={accountStatusEnabled && !account && accountStatusQuery.isError}
    retryAccountStatus={() => { void accountStatusQuery.refetch() }}
  />
}

type ScopeGuard = () => boolean

function assertCurrent(isCurrent: ScopeGuard) {
  if (!isCurrent()) throw Object.assign(new Error('Email subscription scope changed'), { name: 'AbortError' })
}

type ScopedOperation<T> = {
  source: SubscribeSource
  isCurrent: ScopeGuard
  run: () => Promise<T>
}
function runScoped<T>({ run, isCurrent }: ScopedOperation<T>): Promise<T> {
  assertCurrent(isCurrent)
  return run()
}

function ScopedEmailSubscriptionForm({
  source,
  pageUrl,
  title,
  subtitle,
  clientOnly = false,
  accountDelivery = false,
  nativeInputGroup,
  ownerId,
  account,
  accountStatusPending,
  accountStatusPaused,
  accountStatusFailed,
  retryAccountStatus,
}: EmailSubscriptionFormProps & {
  ownerId: string | null
  account: EmailSubscriptionStatus | undefined
  accountStatusPending: boolean
  accountStatusPaused: boolean
  accountStatusFailed: boolean
  retryAccountStatus: () => void
}) {
  const { isMobile } = useResponsive({ clientOnly })
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors, isMobile), [colors, isMobile])

  const queryClient = useQueryClient()
  const accountStatusKey = queryKeys.emailSubscriptionStatus(ownerId)

  const [email, setEmail] = useState(() => account?.subscribed ? '' : account?.email ?? '')
  const emailRef = useRef(email)
  const consentRecipientRef = useRef<string | null>(null)
  const scopeRef = useRef<symbol | null>(null)
  useLayoutEffect(() => {
    scopeRef.current = Symbol()
    return () => { scopeRef.current = null }
  }, [])

  const getScopeGuard = (): ScopeGuard => {
    const revision = scopeRef.current
    const sessionGeneration = getAuthSessionGeneration()
    const writeMark = getSessionWriteMark()
    return () => {
      const current = useAuthStore.getState()
      const currentOwner = current.isAuthenticated ? current.userId : null
      const currentAccount = accountDelivery && ownerId
        ? queryClient.getQueryData<EmailSubscriptionStatus>(accountStatusKey)
        : undefined
      return !isAuthTransitionBlocked() && revision !== null && scopeRef.current === revision && currentOwner === ownerId
        && (currentAccount?.email ?? null) === (account?.email ?? null)
        && getAuthSessionGeneration() === sessionGeneration && getSessionWriteMark() === writeMark
    }
  }
  const [emailErrorShown, setEmailErrorShown] = useState(false)
  const emailEdited = useRef(false)
  const emailErrorId = `${useId()}-newsletter-email-error`
  const web = Platform.OS === 'web'
  const groupHandlers = web ? undefined : nativeInputGroup
  const inputCol = useRef<ViewInstance | null>(null)
  const attachInputCol = useCallback((node: ViewInstance | null) => {
    // Поле может исчезнуть без blur при успехе подписки или смене аккаунта.
    if (!node && inputCol.current) groupHandlers?.onBlur(inputCol.current)
    inputCol.current = node
  }, [groupHandlers])
  const emailValid = EMAIL_RE.test(email.trim())
  const [localError, setLocalError] = useState<string | null>(null)
  // Согласие спрашиваем на каждой отправке и не подставляем ранее данное:
  // предотмеченный чекбокс не является действительным согласием.
  const [consent, setConsent] = useState<'unchecked' | 'checked' | 'missing'>('unchecked')
  const consentChecked = consent === 'checked'
  const showAccountSend = account?.subscribed === true && Boolean(pageUrl)

  const sendMutation = useMutation({
    mutationFn: runScoped<void>,
    onSuccess: (_result, { isCurrent, source: sendSource }) => {
      if (!isCurrent()) return
      queueAnalyticsEvent('quest_email_send', { source: sendSource })
    },
    onError: (error, { isCurrent }) => {
      if (!isCurrent() || !(error instanceof NotSubscribedError)) return
      // Отписался в другой вкладке/письме: возвращаем форму подписки с причиной.
      setLocalError(error.message)
      const address = account?.email ?? ''
      if (!emailRef.current && address) {
        emailRef.current = address
        setEmail(address)
      }
      queryClient.setQueryData<EmailSubscriptionStatus>(accountStatusKey, (current) =>
        current ? { ...current, subscribed: false } : current,
      )
    },
  })

  const mutation = useMutation({
    mutationFn: runScoped<Awaited<ReturnType<typeof subscribeEmail>>>,
    onSuccess: (result, { isCurrent, source: submitSource }) => {
      if (!isCurrent()) return
      queueAnalyticsEvent('email_subscribe', {
        source: submitSource,
        status: result.status,
        ...(result.confirmation_resent !== undefined
          ? { confirmation_resent: result.confirmation_resent }
          : {}),
      })
    },
  })

  const succeeded = mutation.isSuccess
  const alreadyExists = mutation.data?.status === 'exists'
  const sentToExisting = mutation.data?.status === 'sent'
  // #2396: адрес ещё не подтверждён — не «уже подписаны». Текст один при любом
  // confirmation_resent: письмо со ссылкой у человека есть в обоих случаях.
  const awaitingConfirmation = mutation.data?.status === 'pending'

  const handleSubmit = () => {
    if (mutation.isPending) return
    if (web) setEmailErrorShown(true)
    const recipient = emailRef.current.trim()
    if (!consentChecked || consentRecipientRef.current !== recipient) {
      // Submit по Enter приходит из поля ввода, где disabled-кнопка вне поля
      // зрения: без явного текста отправка выглядит как молчаливый отказ.
      // Причина относится к чекбоксу, поэтому не идёт в ошибку поля email —
      // иначе валидный адрес подсвечивается красным без причины.
      setConsent('missing')
      return
    }
    if (!EMAIL_RE.test(recipient)) {
      if (!web) setLocalError(i18nT('errorsStatic:api.backendErrors.invalidEmail'))
      return
    }
    setLocalError(null)
    // Фиксируем локальное/user-linked согласие той же версией, которая уходит
    // вместе с email lead. Оба пути запускаются только после явной отметки.
    const isCurrent = getScopeGuard()
    if (!isCurrent()) return
    void recordActionConsent(EMAIL_SUBSCRIPTION_CONSENT.type, EMAIL_SUBSCRIPTION_CONSENT.version, isCurrent)
    mutation.mutate({
      source, isCurrent,
      run: () => subscribeEmail(recipient, source, pageUrl ?? undefined, {
        granted: true,
        version: EMAIL_SUBSCRIPTION_CONSENT.version,
      }),
    })
  }

  const invalidEmailText = web && emailErrorShown && !emailValid
    ? i18nT('errorsStatic:api.backendErrors.invalidEmail') : null
  const errorText = invalidEmailText ?? localError ?? (mutation.isError ? (mutation.error as Error)?.message : null)

  return (
    <View style={styles.wrapper}>
      <ResponsiveContainer maxWidth="xl" padding clientOnly={clientOnly}>
        <View style={styles.card}>
          <View style={styles.iconRow}>
            <View style={styles.iconWrap}>
              <Feather name="mail" size={isMobile ? 20 : 22} color={colors.primaryDark} />
            </View>
          </View>

          <View style={[styles.textBlock, isMobile ? styles.textBlockStacked : styles.textBlockRow]}>
            <Text style={styles.title}>{title ?? i18nT('sharedStatic:subscription.defaultTitle')}</Text>
            <Text style={styles.subtitle}>
              {showAccountSend
                ? i18nT('sharedStatic:subscription.sendQuestSubtitle', { email: account?.email ?? '' })
                : (subtitle ?? i18nT('sharedStatic:subscription.defaultSubtitle'))}
            </Text>
          </View>

          {accountStatusPaused ? (
            <View style={[styles.formCol, isMobile ? styles.formColStacked : styles.formColRow]}>
              <Text style={styles.errorText} accessibilityRole="alert">
                {i18nT('sharedStatic:subscription.emailStatusOffline')}
              </Text>
              <Button variant="outline" label={i18nT('sharedStatic:subscription.emailStatusRetry')}
                disabled onPress={() => { if (getScopeGuard()()) retryAccountStatus() }} testID="quest-email-status-retry" />
            </View>
          ) : accountStatusPending ? (
            <View style={[styles.formCol, isMobile ? styles.formColStacked : styles.formColRow]}>
              <ActivityIndicator color={colors.primaryDark} testID="quest-email-status-loading" />
            </View>
          ) : showAccountSend ? (
            sendMutation.isSuccess ? (
              <View style={[styles.successRow, isMobile ? styles.fieldsStacked : styles.fieldsRow]}>
                <Feather name="check-circle" size={18} color={colors.primaryDark} />
                <Text style={styles.successText} accessibilityLiveRegion="polite">
                  {i18nT('sharedStatic:subscription.sendQuestSent', { email: account?.email ?? '' })}
                </Text>
              </View>
            ) : (
              <View style={[styles.formCol, isMobile ? styles.formColStacked : styles.formColRow]}>
                <Button
                  label={i18nT('sharedStatic:subscription.sendQuestButton')}
                  onPress={() => {
                    const isCurrent = getScopeGuard()
                    if (pageUrl && isCurrent()) sendMutation.mutate({
                      source, isCurrent,
                      run: () => sendQuestToEmail(pageUrl, () => assertCurrent(isCurrent)),
                    })
                  }}
                  variant="primary"
                  size="md"
                  fullWidth={isMobile}
                  loading={sendMutation.isPending}
                  disabled={sendMutation.isPending}
                  icon={<Feather name="send" size={16} color={colors.textOnPrimary} />}
                  style={styles.submitBtn}
                  accessibilityLabel={i18nT('sharedStatic:subscription.sendQuestA11y', {
                    email: account?.email ?? '',
                  })}
                  testID="quest-email-send"
                />
                {sendMutation.isError && (
                  <Text style={styles.errorText} accessibilityLiveRegion="polite">
                    {(sendMutation.error as Error)?.message}
                  </Text>
                )}
              </View>
            )
          ) : succeeded ? (
            <View style={[styles.successRow, isMobile ? styles.fieldsStacked : styles.fieldsRow]}>
              <Feather
                name={awaitingConfirmation ? 'mail' : 'check-circle'}
                size={18}
                color={colors.primaryDark}
              />
              <Text style={styles.successText}>
                {sentToExisting
                  ? i18nT('sharedStatic:subscription.questSentExisting')
                  : awaitingConfirmation
                  ? source === 'quest'
                    ? i18nT('sharedStatic:subscription.pendingConfirmQuest')
                    : i18nT('sharedStatic:subscription.pendingConfirm')
                  : alreadyExists
                  ? i18nT('shared:components.common.EmailSubscriptionForm.vy_uzhe_podpisany_spasibo_chto_s_nami_6014714e')
                  : source === 'quest'
                    ? i18nT('sharedStatic:subscription.checkMailQuest')
                    : i18nT('sharedStatic:subscription.checkMail')}
              </Text>
            </View>
          ) : (
            <View style={[styles.formCol, isMobile ? styles.formColStacked : styles.formColRow]}>
              {accountStatusFailed ? (
                <View>
                  <Text style={styles.errorText} accessibilityRole="alert">
                    {i18nT('sharedStatic:subscription.emailStatusUnknown')}
                  </Text>
                  <Button variant="outline" label={i18nT('sharedStatic:subscription.emailStatusRetry')}
                    onPress={() => { if (getScopeGuard()()) retryAccountStatus() }} testID="quest-email-status-retry" />
                </View>
              ) : null}
              <View style={[styles.fields, isMobile ? styles.fieldsStacked : styles.fieldsRow]}>
                <View
                  style={styles.inputCol}
                  ref={groupHandlers ? attachInputCol : undefined}
                  collapsable={groupHandlers ? false : undefined}
                  onLayout={groupHandlers ? () => { if (inputCol.current) groupHandlers.onLayout(inputCol.current) } : undefined}
                >
                  <TextInput
                    value={email}
                    onChangeText={(t) => {
                      emailEdited.current = true
                      if (emailRef.current.trim() !== t.trim()) {
                        if (scopeRef.current !== null) scopeRef.current = Symbol()
                        consentRecipientRef.current = null
                        setConsent('unchecked')
                        mutation.reset()
                        sendMutation.reset()
                      }
                      emailRef.current = t
                      setEmail(t)
                      if (localError) setLocalError(null)
                    }}
                    onFocus={groupHandlers ? () => { if (inputCol.current) groupHandlers.onFocus(inputCol.current) } : undefined}
                    onBlur={web ? () => {
                      if (emailEdited.current) setEmailErrorShown(true)
                    } : groupHandlers ? () => { if (inputCol.current) groupHandlers.onBlur(inputCol.current) } : undefined}
                    onSubmitEditing={handleSubmit}
                    placeholder={i18nT('shared:components.common.EmailSubscriptionForm.vash_email_com_3f97bbae')}
                    placeholderTextColor={colors.textMuted}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoComplete="email"
                    autoCorrect={false}
                    editable={!mutation.isPending}
                    returnKeyType="go"
                    style={[styles.input, !!errorText && styles.inputError]}
                    {...(web ? webAccessibilityProps({
                      'aria-invalid': !!invalidEmailText,
                      'aria-describedby': errorText ? emailErrorId : undefined,
                    }) : {})}
                    accessibilityLabel={i18nT('shared:components.common.EmailSubscriptionForm.email_dlya_podpiski_na_novye_marshruty_54ea0434')}
                  />
                  {!!errorText && (
                    <Text nativeID={web ? emailErrorId : undefined} style={styles.errorText} accessibilityLiveRegion="polite">
                      {errorText}
                    </Text>
                  )}
                </View>
                <Button
                  label={i18nT('shared:components.common.EmailSubscriptionForm.podpisatsya_593e3a3e')}
                  onPress={handleSubmit}
                  variant="primary"
                  size="md"
                  fullWidth={isMobile}
                  loading={mutation.isPending}
                  disabled={mutation.isPending || !consentChecked || (web && !emailValid)}
                  style={styles.submitBtn}
                  accessibilityLabel={i18nT('shared:components.common.EmailSubscriptionForm.podpisatsya_na_rassylku_novyh_marshrutov_1ccbe1b4')}
                />
              </View>

              <ConsentCheckbox
                checked={consentChecked}
                onToggle={(next) => {
                  consentRecipientRef.current = next ? emailRef.current.trim() : null
                  setConsent(next ? 'checked' : 'unchecked')
                }}
                testID="email-subscribe-consent"
                accessibilityLabel={i18nT('sharedStatic:subscription.consentA11y')}
              >
                {i18nT(EMAIL_SUBSCRIPTION_CONSENT.labelKey)}
              </ConsentCheckbox>
              {consent === 'missing' && (
                <Text style={styles.consentErrorText} accessibilityLiveRegion="polite">
                  {i18nT('sharedStatic:subscription.consentRequired')}
                </Text>
              )}

              <Link href="/privacy" style={styles.privacyLink}>
                {i18nT('sharedStatic:subscription.privacyLink')}
              </Link>
            </View>
          )}
        </View>
      </ResponsiveContainer>
    </View>
  )
}

const createStyles = (colors: ThemedColors, isMobile: boolean) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
      paddingVertical: isMobile ? 12 : 20,
    },
    card: {
      borderRadius: DESIGN_TOKENS.radii.xl,
      borderWidth: 1,
      borderColor: colors.primaryAlpha30,
      backgroundColor: colors.surface,
      paddingHorizontal: isMobile ? 16 : 28,
      paddingVertical: isMobile ? 18 : 24,
      flexDirection: isMobile ? 'column' : 'row',
      alignItems: isMobile ? 'flex-start' : 'center',
      // Узкий контейнер на desktop-вьюпорте: форма переносится на вторую строку,
      // а не сжимает колонку обещания до нечитаемой ширины.
      flexWrap: 'wrap',
      gap: isMobile ? 14 : 20,
      ...Platform.select({
        web: {
          boxShadow: `0 2px 16px rgba(0,0,0,0.06), 0 1px 4px rgba(0,0,0,0.04)`,
          backgroundImage: `linear-gradient(135deg, ${colors.surface} 0%, ${colors.primarySoft}66 100%)`,
        },
      }),
    },
    iconRow: { flexShrink: 0 },
    iconWrap: {
      width: 44,
      height: 44,
      borderRadius: DESIGN_TOKENS.radii.full,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primaryAlpha30,
      alignItems: 'center',
      justifyContent: 'center',
    },
    textBlock: { gap: 4 },
    textBlockStacked: { width: '100%' },
    textBlockRow: { flex: 1, minWidth: TEXT_MIN_WIDTH },
    title: {
      fontSize: isMobile ? 15 : 17,
      fontWeight: '700',
      color: colors.text,
      letterSpacing: -0.2,
    },
    subtitle: {
      fontSize: isMobile ? 13 : 14,
      color: colors.textMuted,
      lineHeight: isMobile ? 19 : 21,
      fontWeight: '400',
    },
    formCol: {
      gap: 10,
    },
    formColStacked: { width: '100%' },
    // Ширина колонки формы в строку: input 240 + кнопка. Ограничение нужно,
    // чтобы строка согласия переносилась внутри колонки, а не растягивала карточку.
    formColRow: { flexShrink: 0, flexGrow: 1, maxWidth: 420, minWidth: 260 },
    fields: {
      flexShrink: 0,
      gap: 10,
      alignItems: 'flex-start',
    },
    fieldsStacked: { width: '100%', flexDirection: 'column' },
    fieldsRow: { flexDirection: 'row', alignItems: 'flex-start' },
    inputCol: {
      gap: 4,
      width: isMobile ? '100%' : 240,
    },
    input: {
      width: '100%',
      height: 44,
      borderRadius: DESIGN_TOKENS.radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      paddingHorizontal: 16,
      fontSize: 14,
      color: colors.text,
      ...Platform.select({ web: { outlineStyle: 'none' } as any }),
    },
    inputError: { borderColor: colors.danger },
    errorText: {
      fontSize: 12,
      color: colors.danger,
      paddingHorizontal: 4,
    },
    // Ошибка согласия живёт рядом с чекбоксом: отступ выравнивает её по метке,
    // а не по краю карточки.
    consentErrorText: {
      fontSize: 12,
      color: colors.danger,
      paddingLeft: 34,
    },
    submitBtn: {
      borderRadius: DESIGN_TOKENS.radii.pill,
    },
    // paddingVertical доводит строку 18dp до 44dp tap-таргета: guard-touch-targets
    // проверяет только явные размеры и такую строку-ссылку не ловит.
    privacyLink: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      color: colors.primaryText,
      paddingVertical: 13,
    },
    successRow: {
      gap: 8,
      alignItems: 'center',
    },
    successText: {
      fontSize: 14,
      color: colors.text,
      fontWeight: '600',
      flexShrink: 1,
    },
  })

export default memo(EmailSubscriptionForm)
