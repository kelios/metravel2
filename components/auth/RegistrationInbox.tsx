import React, { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { resetPasswordLinkApi } from '@/api/auth'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { authFailureFromError, type PasswordResetOutcome } from '@/utils/authFailure'

type Props = { email: string; onLogin: () => void; onChangeEmail: () => void }

export default function RegistrationInbox({ email, onLogin, onChangeEmail }: Props) {
  const colors = useThemedColors()
  const pending = useRef(false)
  const [sending, setSending] = useState(false)
  const [cooldown, setCooldown] = useState(false)
  const [result, setResult] = useState<PasswordResetOutcome | null>(null)

  useEffect(() => {
    if (!cooldown) return
    const timer = setTimeout(() => setCooldown(false), 30000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const resend = async () => {
    if (pending.current || cooldown) return
    pending.current = true
    setSending(true)
    setResult(null)
    try {
      // #4232. A password setup link also activates a pending account.
      // Re-registering would invalidate the original link and require keeping the password.
      setResult(await resetPasswordLinkApi(email))
    } catch (error) {
      setResult(authFailureFromError(error, i18nT('errorsStatic:api.auth.resetInstructionsFailed')))
    } finally {
      setSending(false)
      setCooldown(true)
      pending.current = false
    }
  }

  return (
    <View testID="registration-inbox" style={{ gap: DESIGN_TOKENS.spacing.md }}>
      <Feather name="mail" size={32} color={colors.primary} />
      <Text accessibilityRole="header" accessibilityLiveRegion="polite"
        style={{ fontSize: DESIGN_TOKENS.typography.sizes.xl, fontWeight: '700', color: colors.text }}>
        {i18nT('auth:registrationInbox.title')}
      </Text>
      <Text style={{ color: colors.text }}>{i18nT('auth:registrationInbox.body')}</Text>
      <Button label={i18nT('auth:components.auth.RegistrationForm.voyti_4b1b46b3')}
        onPress={onLogin} testID="registration-inbox-login" />
      <Text style={{ color: colors.textSecondary }}>{i18nT('auth:registrationInbox.help')}</Text>
      <ButtonGroup>
        <Button variant="ghost" label={i18nT('auth:registrationInbox.change')}
          disabled={sending} onPress={onChangeEmail} />
        <Button label={i18nT('auth:registrationInbox.resend')} variant="outline"
          onPress={resend} disabled={sending || cooldown} loading={sending} testID="registration-inbox-resend" />
      </ButtonGroup>
      {result && (
        <Text accessibilityLiveRegion="polite" style={{ color: result.ok ? colors.text : colors.danger }}>
          {result.ok ? i18nT('errorsStatic:api.auth.passwordResetRequested') : result.message}
        </Text>
      )}
    </View>
  )
}
