import { StyleSheet, Text } from 'react-native'
import type { Href } from 'expo-router'

import LinkPressable from '@/components/ui/LinkPressable'

import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { resolveAuthCancelHref } from '@/utils/authNavigation'

type AuthEntryCancelProps = {
  redirect: unknown
  disabled?: boolean
}

/** Выход со входа или регистрации к исходному адресу, без входа в аккаунт (#4158). SPA-переход на web — через LinkPressable (#2901). */
export default function AuthEntryCancel({ redirect, disabled = false }: AuthEntryCancelProps) {
  const href = resolveAuthCancelHref(redirect)
  const colors = useThemedColors()
  if (!href) return null
  const label = i18nT('authStatic:authScreen.returnToRoute')
  return (
    <LinkPressable
      href={href as Href}
      disabled={disabled}
      accessibilityLabel={label}
      testID="auth-entry-cancel"
      style={styles.hit}
    >
      <Text style={[styles.text, { color: colors.primaryText }]}>{label}</Text>
    </LinkPressable>
  )
}

const styles = StyleSheet.create({
  hit: {
    minHeight: 44,
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    paddingHorizontal: 12,
  },
  text: {
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
})
