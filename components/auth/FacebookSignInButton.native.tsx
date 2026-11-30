import Feather from '@expo/vector-icons/Feather'
import { getRandomValues as getNativeRandomValues } from 'expo-crypto'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import type {
  FacebookCredential,
  FacebookSignInButtonProps,
} from '@/components/auth/facebookLoginTypes'
import { SOCIAL_AUTH_BUTTON_GEOMETRY } from '@/components/auth/socialAuthButtonGeometry'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'

type FacebookNativeSdk = typeof import('react-native-fbsdk-next')

export const isFacebookNativeLoginEnabled = () =>
  String(process.env.EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED || '')
    .trim()
    .toLowerCase() === 'true'

export const getFacebookNativePermissions = (
  mode: FacebookSignInButtonProps['mode'],
) => (mode === 'rerequest_email' ? ['email'] : ['public_profile', 'email'])

const normalizeGrantedScopes = (permissions: string[] | undefined) =>
  Array.from(
    new Set((permissions || []).map((scope) => scope.trim()).filter(Boolean)),
  )

export const getFacebookNativeCredential = (
  accessToken: string | undefined,
  permissions: string[] | undefined,
): FacebookCredential | null => {
  const normalizedToken = String(accessToken || '').trim()
  if (!normalizedToken) return null
  const grantedScopes = normalizeGrantedScopes(permissions)
  return {
    kind: 'access_token',
    accessToken: normalizedToken,
    grantedScopes,
    emailPermissionGranted: grantedScopes.includes('email'),
  }
}

/**
 * Nonce одноразовый и проверяется сервером против claim `nonce` в OIDC-токене,
 * поэтому источник случайности обязан быть криптографическим.
 *
 * Источников два, и порядок важен. На устройстве бандл исполняет Hermes, а он
 * Web Crypto не реализует: ни `react-native`, ни winter-runtime `expo` не
 * ставят `globalThis.crypto`, и в бинаре hermesvm нет символа
 * `getRandomValues`. Проверка «есть ли Web Crypto» на iPhone всегда
 * отрицательна, поэтому CSPRNG даёт нативный `expo-crypto` (под ExpoCrypto
 * линкуется в iOS-сборку, модуль автолинкуется на Android). Ветка Web Crypto
 * остаётся для runtime, где он есть (Node в тестах, web-окружения).
 *
 * Нули считаются отказом источника: заглушённый нативный модуль возвращает
 * нулевой буфер, а константный nonce хуже отсутствия входа — попытка не
 * начинается.
 */
export const createFacebookLoginNonce = (): string => {
  const bytes = new Uint8Array(16)
  try {
    const cryptoApi = (globalThis as { crypto?: Crypto }).crypto
    if (typeof cryptoApi?.getRandomValues === 'function') {
      cryptoApi.getRandomValues(bytes)
    } else {
      getNativeRandomValues(bytes)
    }
  } catch {
    return ''
  }
  if (bytes.every((byte) => byte === 0)) return ''
  // Meta принимает nonce только как строку без пробелов и спецсимволов, hex это
  // условие выполняет.
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Limited Login отдаёт OIDC-токен отдельно от результата диалога, поэтому
 * привязку «этот токен получен этой попыткой» делает nonce: SDK кладёт в
 * `AuthenticationToken.nonce` значение из декодированного ответа, и чужой либо
 * устаревший токен здесь не совпадёт.
 *
 * Набор разрешений в limited-режиме приходит не всегда; пустой набор — это
 * «неизвестно», а не «email не выдан». Решение отдаётся серверу, который
 * отвечает `facebook_email_completion_required`, и дальше работает общий
 * сценарий дополнения email.
 */
export const getFacebookLimitedCredential = (
  authenticationToken: string | undefined,
  requestNonce: string,
  tokenNonce: string | undefined,
  permissions: string[] | undefined,
): FacebookCredential | null => {
  const normalizedToken = String(authenticationToken || '').trim()
  const normalizedRequestNonce = String(requestNonce || '').trim()
  if (!normalizedToken || !normalizedRequestNonce) return null
  const normalizedTokenNonce = String(tokenNonce || '').trim()
  if (normalizedTokenNonce && normalizedTokenNonce !== normalizedRequestNonce) {
    return null
  }
  const grantedScopes = normalizeGrantedScopes(permissions)
  return {
    kind: 'authentication_token',
    authenticationToken: normalizedToken,
    nonce: normalizedRequestNonce,
    grantedScopes,
    emailPermissionGranted:
      grantedScopes.length === 0 || grantedScopes.includes('email'),
  }
}

export default function FacebookSignInButton({
  onSuccess,
  onError,
  onCancel,
  disabled,
  mode = 'sign_in',
}: FacebookSignInButtonProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [loading, setLoading] = useState(false)
  const [sdkUnavailable, setSdkUnavailable] = useState(false)
  const sdkRef = useRef<FacebookNativeSdk | null>(null)
  const onSuccessRef = useRef(onSuccess)
  const onErrorRef = useRef(onError)
  const onCancelRef = useRef(onCancel)
  const enabled = isFacebookNativeLoginEnabled()
  const appId = String(process.env.EXPO_PUBLIC_META_APP_ID || '').trim()

  useEffect(() => {
    onSuccessRef.current = onSuccess
    onErrorRef.current = onError
    onCancelRef.current = onCancel
  })

  if (!enabled) return null

  const unavailable = !appId || sdkUnavailable

  /**
   * Meta SDK поднимается только нажатием кнопки (#3543): ни запуск приложения,
   * ни открытие экрана входа не исполняют Meta-код и не ходят в Graph API. На
   * iOS запуск SDK из AppDelegate вырезан патчем адаптера
   * (`patches/react-native-fbsdk-next+*.patch`), на Android выключен
   * `com.facebook.sdk.AutoInitEnabled`; поэтому `initializeSDK` здесь —
   * единственная точка старта. Нативные вызовы обоих модулей идут через одну
   * очередь, так что инициализация гарантированно опережает вход.
   * setLoginBehavior — Android-only, на iOS это no-op.
   */
  const startSdkOnPress = async (): Promise<FacebookNativeSdk> => {
    if (sdkRef.current) return sdkRef.current
    const sdk = await import('react-native-fbsdk-next')
    sdk.Settings.initializeSDK()
    sdk.LoginManager.setLoginBehavior('native_with_fallback')
    sdkRef.current = sdk
    return sdk
  }

  const runLimitedLogin = async (
    sdk: FacebookNativeSdk,
    permissions: string[],
  ): Promise<FacebookCredential | null | 'cancelled'> => {
    const nonce = createFacebookLoginNonce()
    if (!nonce) return null
    const result = await sdk.LoginManager.logInWithPermissions(
      permissions,
      'limited',
      nonce,
    )
    if (result.isCancelled) return 'cancelled'
    const token = await sdk.AuthenticationToken.getAuthenticationTokenIOS()
    return getFacebookLimitedCredential(
      token?.authenticationToken,
      nonce,
      token?.nonce,
      result.grantedPermissions,
    )
  }

  const runClassicLogin = async (
    sdk: FacebookNativeSdk,
    permissions: string[],
  ): Promise<FacebookCredential | null | 'cancelled'> => {
    const result = await sdk.LoginManager.logInWithPermissions(permissions)
    if (result.isCancelled) return 'cancelled'
    const currentAccessToken = await sdk.AccessToken.getCurrentAccessToken()
    return getFacebookNativeCredential(
      currentAccessToken?.accessToken,
      currentAccessToken?.permissions || result.grantedPermissions,
    )
  }

  const handlePress = async () => {
    if (disabled || loading || unavailable) return
    setLoading(true)
    let sdk: FacebookNativeSdk
    try {
      sdk = await startSdkOnPress()
    } catch {
      sdkRef.current = null
      setSdkUnavailable(true)
      setLoading(false)
      onErrorRef.current?.(i18nT('authStatic:facebook.sdkLoadFailed'))
      return
    }
    try {
      const permissions = getFacebookNativePermissions(mode)
      // iOS идёт только через Limited Login: классический режим требует
      // согласия ATT, которого приложение не запрашивает (#1918).
      const credential =
        Platform.OS === 'ios'
          ? await runLimitedLogin(sdk, permissions)
          : await runClassicLogin(sdk, permissions)
      if (credential === 'cancelled') {
        onCancelRef.current?.()
        return
      }
      if (!credential) {
        onErrorRef.current?.(i18nT('authStatic:facebook.signInFailed'))
        return
      }
      onSuccessRef.current(credential)
    } catch {
      onErrorRef.current?.(i18nT('authStatic:facebook.signInFailed'))
    } finally {
      setLoading(false)
    }
  }

  const isDisabled = Boolean(disabled || loading || unavailable)
  const idleLabel =
    mode === 'rerequest_email'
      ? i18nT('authStatic:facebook.rerequestEmail')
      : i18nT('authStatic:facebook.signIn')

  return (
    <Pressable
      onPress={handlePress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={
        unavailable ? i18nT('authStatic:facebook.unavailableA11y') : idleLabel
      }
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      testID="facebook-sign-in-button"
      style={({ pressed }) => [
        styles.button,
        isDisabled && styles.buttonDisabled,
        pressed && styles.buttonPressed,
      ]}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="small" color={colors.textOnPrimary} />
        ) : (
          <Feather name="facebook" size={20} color={colors.textOnPrimary} />
        )}
        <Text style={styles.text}>
          {unavailable
            ? i18nT('authStatic:facebook.unavailable')
            : loading
              ? i18nT('authStatic:facebook.loading')
              : idleLabel}
        </Text>
      </View>
    </Pressable>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    button: {
      width: '100%',
      minHeight: SOCIAL_AUTH_BUTTON_GEOMETRY.minHeight,
      borderRadius: SOCIAL_AUTH_BUTTON_GEOMETRY.borderRadius,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.info,
    },
    buttonDisabled: {
      opacity: SOCIAL_AUTH_BUTTON_GEOMETRY.disabledOpacity,
    },
    buttonPressed: {
      opacity: SOCIAL_AUTH_BUTTON_GEOMETRY.pressedOpacity,
      transform: [{ scale: SOCIAL_AUTH_BUTTON_GEOMETRY.pressedScale }],
    },
    content: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SOCIAL_AUTH_BUTTON_GEOMETRY.contentGap,
      paddingHorizontal: SOCIAL_AUTH_BUTTON_GEOMETRY.paddingHorizontal,
    },
    text: {
      color: colors.textOnPrimary,
      fontSize: SOCIAL_AUTH_BUTTON_GEOMETRY.fontSize,
      fontWeight: '600',
      flexShrink: 1,
      textAlign: 'center',
    },
  })
