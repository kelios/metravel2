// Диалог обращения со страниц квестов: имя, e-mail, текст, согласие.
//
// Общий каркас двух форм — «Сообщить о неточности» (#1480) и «Попросить квест»
// (#5537). Обе уходят в тот же контракт, что и форма на /contact и /about
// (`sendFeedback` → POST /api/feedback/): отдельного эндпоинта нет, адрес страницы
// и контекст дописывает вызывающий в `buildMessage`.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ConsentCheckbox from '@/components/legal/ConsentCheckbox'
import { sendFeedback } from '@/api/misc'
import { useAuthStore } from '@/stores/authStore'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { translate as i18nT } from '@/i18n'

const { spacing, radii } = DESIGN_TOKENS

type Props = {
  visible: boolean
  onClose: () => void
  title: string
  /** Строка под шапкой: к чему относится обращение. */
  note?: string
  /** Подпись поля текста: подсказка внутри поля либо, с `fieldLabels`, строка над ним. */
  messageLabel: string
  initialMessage?: string
  /** Подписи над полями: предзаполненное поле не показывает подсказку. */
  fieldLabels?: boolean
  /** Поле имени не показываем, а серверу (имя обязательно) шлём профиль или это слово. */
  anonymousName?: string
  buildMessage: (message: string) => string
  /** Путь страницы для письма; без него сервер получает только текст. */
  pageUrl?: string
  testIdPrefix: string
  /** Сообщение об успешной отправке показывает вызывающий. */
  onSent?: () => void
}

type Field = 'name' | 'email' | 'message'
type FormError = { field?: Field; text: string }

const isEmailValid = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())

// Закрытие сохраняет черновик, смена владельца удаляет его вместе с согласием.
export default function QuestFeedbackDialog(props: Props) {
  const owner = useAuthStore(state => state.isAuthenticated && state.userId ? 'user:' + state.userId : 'guest')
  return <QuestFeedbackForm key={owner} {...props} />
}

function QuestFeedbackForm({
  visible,
  onClose,
  title,
  note,
  messageLabel,
  initialMessage = '',
  fieldLabels = false,
  anonymousName,
  buildMessage,
  pageUrl,
  testIdPrefix,
  onSent,
}: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  // Стор напрямую, а не `useAuth`: диалог живёт внутри визарда квеста и не
  // должен требовать AuthProvider в дереве (в тестах его нет).
  const username = useAuthStore(state => state.isAuthenticated && state.userId ? state.username : '')
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState(initialMessage)
  const [agree, setAgree] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<FormError | null>(null)
  const inputs = useRef<Partial<Record<Field, { focus: () => void } | null>>>({})

  // Имя подставляем один раз за открытие: иначе очищенное игроком поле
  // возвращало бы себе значение из профиля на каждом ре-рендере.
  const namePrefilled = useRef(false)
  useEffect(() => {
    if (!visible) {
      namePrefilled.current = false
      return
    }
    if (namePrefilled.current) return
    namePrefilled.current = true
    if (username) setName(username)
  }, [username, visible])

  const handleClose = useCallback(() => {
    if (sending) return
    setError(null)
    onClose()
  }, [onClose, sending])

  const failField = (field: Field, text: string) => {
    setError({ field, text })
    inputs.current[field]?.focus()
  }

  const handleSubmit = () => {
    if (sending) return
    const senderName = anonymousName ? (username?.trim() || anonymousName) : name.trim()
    const values: Record<Field, string> = { name: senderName, email: email.trim(), message: message.trim() }
    const order: Field[] = fieldLabels ? ['message', 'email', 'name'] : ['name', 'email', 'message']
    const missing = order.find((field) => !values[field])
    if (missing) {
      failField(missing, i18nT('quests:components.quests.QuestInaccuracyReportModal.fillAllFields'))
      return
    }
    if (!isEmailValid(email)) {
      failField('email', i18nT('quests:components.quests.QuestInaccuracyReportModal.invalidEmail'))
      return
    }
    if (!agree) {
      setError({ text: i18nT('home:components.about.ContactForm.nuzhno_soglasie_add49b70') })
      return
    }

    void (async () => {
      setSending(true)
      setError(null)
      try {
        const args = [senderName, values.email, buildMessage(values.message)] as const
        await (pageUrl ? sendFeedback(...args, pageUrl) : sendFeedback(...args))
        if (!mounted.current) return
        setMessage(initialMessage)
        setAgree(false)
        onSent?.()
        onClose()
      } catch (e: unknown) {
        if (!mounted.current) return
        setError({
          text: (e instanceof Error && e.message) ||
            i18nT('quests:components.quests.QuestInaccuracyReportModal.sendFailed'),
        })
      } finally {
        if (mounted.current) setSending(false)
      }
    })()
  }

  const errorText = error ? (
    <Text style={styles.error} role="alert" testID={`${testIdPrefix}-error`}>
      {error.text}
    </Text>
  ) : null

  const renderField = (field: Field, label: string, value: string, onChange: (text: string) => void, props: TextInputProps) => {
    const invalid = error?.field === field
    return (
      <>
        {fieldLabels ? <Text style={styles.label}>{label}</Text> : null}
        <TextInput
          {...props}
          {...(Platform.OS === 'web' ? { 'aria-invalid': invalid } : null)}
          ref={(node) => { inputs.current[field] = node }}
          style={[styles.input, field === 'message' && styles.textarea, invalid && styles.inputInvalid]}
          value={value}
          onChangeText={onChange}
          placeholder={fieldLabels ? undefined : label}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={label}
          testID={`${testIdPrefix}-${field}`}
        />
        {invalid ? errorText : null}
      </>
    )
  }

  const nameField = anonymousName ? null : renderField(
    'name',
    i18nT('quests:components.quests.QuestInaccuracyReportModal.namePlaceholder'),
    name,
    setName,
    { autoComplete: 'name' },
  )
  const emailField = renderField(
    'email',
    i18nT('quests:components.quests.QuestInaccuracyReportModal.emailPlaceholder'),
    email,
    setEmail,
    {
      ...(Platform.OS === 'web' ? { dataSet: { questReportField: 'email' } } : {}),
      keyboardType: 'email-address',
      autoComplete: 'email',
      autoCapitalize: 'none',
    },
  )
  const messageField = renderField('message', messageLabel, message, setMessage, {
    multiline: true,
    numberOfLines: 4,
    textAlignVertical: 'top',
  })

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      {...(Platform.OS === 'web' ? { 'aria-label': title } : null)}
    >
      {/* Modal — отдельное окно: ни `softwareKeyboardLayoutMode` из app.json, ни
          useQuestKeyboardReveal визарда на него надёжно не действуют. На iOS
          padding поднимает контент, а на Android height ужимает отдельное окно
          над IME, чтобы закреплённый подвал не оставался под клавиатурой. */}
      <KeyboardAvoidingView
        style={styles.keyboardAvoider}
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
      >
        <View style={styles.overlay}>
          {/* Подложка — сосед листа, а не обёртка (#2434): обёртка прячет поля от
              VoiceOver. На web она только для указателя: с клавиатуры — Escape и ✕. */}
          {Platform.OS === 'web' ? (
            <View
              aria-hidden
              style={styles.backdrop}
              testID={`${testIdPrefix}-backdrop`}
              {...{ onClick: handleClose }}
            />
          ) : (
            <Pressable
              accessible={false}
              importantForAccessibility="no"
              onPress={handleClose}
              style={styles.backdrop}
              testID={`${testIdPrefix}-backdrop`}
            />
          )}
          <View style={styles.sheet} testID={`${testIdPrefix}-modal`}>
            <View style={styles.header}>
              <Text style={styles.title}>{title}</Text>
              <Pressable
                onPress={handleClose}
                hitSlop={10}
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel={i18nT('common:action.close')}
                testID={`${testIdPrefix}-close`}
              >
                <Feather name="x" size={20} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.scroll}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="none"
              contentContainerStyle={styles.body}
            >
              {note ? <Text style={styles.note} numberOfLines={2}>{note}</Text> : null}
              {fieldLabels ? messageField : nameField}
              {emailField}
              {fieldLabels ? nameField : messageField}

              <ConsentCheckbox
                checked={agree}
                onToggle={setAgree}
                testID={`${testIdPrefix}-consent`}
                accessibilityLabel={i18nT('home:components.about.ContactForm.soglasen_na_obrabotku_personalnyh_dannyh_2823c5ba')}
              >
                {i18nT('home:components.about.ContactForm.soglasen_na_na_obrabotku_personalnyh_dannyh_ffa70353')}
              </ConsentCheckbox>
            </ScrollView>

            {/* Отправка закреплена в подвале ВНЕ ScrollView. Внутри списка полей
                кнопка на iOS перерастала `maxHeight` шита и уезжала под
                клавиатуру: ScrollView без `flexShrink` не отдавал ей место, а
                `flexGrow` контента только это усугублял (#1480, iOS-приёмка
                22.08.2026). Теперь `scroll` ужимается, а подвал с кнопкой и
                ошибкой всегда над клавиатурой — как в PointEditorSheet. */}
            <View style={styles.footer}>
              {error && !error.field ? errorText : null}
              <View style={styles.actions}>
                <Button
                  label={i18nT('quests:components.quests.QuestInaccuracyReportModal.submit')}
                  onPress={handleSubmit}
                  variant="primary"
                  size="md"
                  loading={sending}
                  testID={`${testIdPrefix}-submit`}
                />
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
      backgroundColor: 'rgba(0,0,0,0.55)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.md,
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
    },
    // Метрики шита держим едиными со второй модалкой квеста —
    // `QuestReviewsModal`: игрок открывает обе с одного экрана.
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
    // `flexShrink: 1`, а НЕ `flex: 1`: шит сам подстраивается под контент (высота
    // не фиксирована, только `maxHeight`), поэтому `flex: 1` со схлопнутым базисом
    // ужал бы ScrollView в ноль. `flexShrink` держит базис по контенту и ужимает
    // список только на переполнении — тогда он и становится прокручиваемым, а
    // закреплённый подвал с кнопкой остаётся над клавиатурой.
    scroll: {
      flexShrink: 1,
    },
    body: {
      padding: spacing.md,
      gap: spacing.sm,
    },
    footer: {
      padding: spacing.md,
      gap: spacing.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    label: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
    },
    note: {
      fontSize: 13,
      color: colors.textMuted,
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
    inputInvalid: {
      borderColor: colors.danger,
    },
    textarea: {
      minHeight: 110,
    },
    error: {
      color: colors.danger,
      fontSize: 13,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
  })
