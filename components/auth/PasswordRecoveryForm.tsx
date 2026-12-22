import { createElement, useEffect, useId, useRef, useState } from 'react'
import { Platform, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import FormFieldWithValidation from '@/components/forms/FormFieldWithValidation'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { globalFocusStyles } from '@/styles/globalFocus'
import type { PasswordResetOutcome } from '@/utils/authFailure'
import { webAccessibilityProps } from '@/utils/webProps'

type Props = {
  initialEmail: string
  onBack: () => void
  requestReset: (email: string) => Promise<PasswordResetOutcome>
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Mounted by the explicit recovery route in the existing login card.
export default function PasswordRecoveryForm({ initialEmail, onBack, requestReset }: Props) {
  const colors = useThemedColors()
  const id = useId()
  const hintId = `${id}-email-instructions`
  const errorId = `${id}-email-error`
  const emailRef = useRef<TextInputInstance>(null)
  const pendingRef = useRef(false)
  const [email, setEmail] = useState(initialEmail)
  const [error, setError] = useState<string>()
  const [outcome, setOutcome] = useState<PasswordResetOutcome>()
  const [busy, setBusy] = useState(false)

  useEffect(() => { emailRef.current?.focus() }, [])

  const requestLink = async () => {
    if (pendingRef.current || outcome?.ok) return
    const trimmed = email.trim()
    if (!EMAIL_RE.test(trimmed)) {
      setError(trimmed
        ? i18nT('auth:components.auth.LoginForm.vvedite_korrektnyy_email_adres_04386f4a')
        : i18nT('auth:components.auth.LoginForm.vvedite_email_adres_51fd4d2d'))
      emailRef.current?.focus()
      return
    }
    setError(undefined)
    setOutcome(undefined)
    pendingRef.current = true
    setBusy(true)
    try {
      setOutcome(await requestReset(trimmed))
    } catch {
      setOutcome({ ok: false, reason: 'unknown', message: i18nT('errorsStatic:api.auth.resetInstructionsFailed') })
    } finally {
      pendingRef.current = false
      setBusy(false)
    }
  }

  const emailLabel = i18nT('auth:components.auth.LoginForm.email_c5e1625d')
  const title = i18nT('authStatic:passwordRecovery.title')
  const titleStyle = { margin: 0, fontSize: 24, lineHeight: 30, fontWeight: '800' as const, color: colors.text }

  return (
    <View testID="password-recovery-step" style={styles.container}>
      {Platform.OS === 'web' ? (
        createElement('h1', {
          style: {
            margin: 0,
            fontSize: 24,
            lineHeight: '30px',
            fontWeight: 800,
            color: colors.text,
          },
        }, title)
      ) : (
        <Text
          style={titleStyle}
          accessibilityRole="header"
          {...webAccessibilityProps({ role: 'heading', 'aria-level': 1 })}
        >
          {title}
        </Text>
      )}
      <Text nativeID={hintId} style={[styles.hint, { color: colors.textMuted }]}>
        {i18nT('authStatic:passwordRecovery.instructions')}
      </Text>
      <FormFieldWithValidation label={emailLabel} error={error} errorId={errorId} required>
        <TextInput
          ref={emailRef}
          value={email}
          onChangeText={(next) => {
            setEmail(next)
            setError(undefined)
            setOutcome(undefined)
          }}
          onSubmitEditing={() => void requestLink()}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          accessibilityLabel={emailLabel}
          autoCorrect={false}
          editable={!busy}
          returnKeyType="done"
          style={[styles.input, globalFocusStyles.focusable, {
            color: colors.text,
            borderColor: error ? colors.danger : colors.border,
            backgroundColor: colors.surface,
          }]}
          {...webAccessibilityProps({
            'aria-label': emailLabel,
            'aria-invalid': !!error,
            'aria-describedby': error ? `${hintId} ${errorId}` : hintId,
          })}
        />
      </FormFieldWithValidation>
      {outcome && (
        <Text
          style={{ color: outcome.ok ? colors.success : colors.dangerDark }}
          {...webAccessibilityProps({ role: outcome.ok ? 'status' : 'alert' })}
        >
          {outcome.ok ? i18nT('errorsStatic:api.auth.passwordResetRequested') : outcome.message}
        </Text>
      )}
      <ButtonGroup>
        <Button
          label={i18nT('authStatic:passwordRecovery.backToLogin')}
          onPress={onBack}
          variant="outline"
        />
        <Button
          label={i18nT('authStatic:passwordRecovery.sendLink')}
          onPress={() => void requestLink()}
          loading={busy}
          disabled={busy || !!outcome?.ok}
          variant="primary"
        />
      </ButtonGroup>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { gap: DESIGN_TOKENS.spacing.sm },
  hint: { fontSize: DESIGN_TOKENS.typography.sizes.sm, lineHeight: 20 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: DESIGN_TOKENS.radii.lg,
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
    fontSize: 16,
  },
})
