import { useCallback, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native'
import { KeyboardFieldGroup } from '@/components/ui/KeyboardFormScrollView'

import { updateGalleryCaption } from '@/api/misc'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'


type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

interface GalleryCaptionEditorProps {
  imageId: string
  caption: string
  disabled?: boolean
  onCaptionChange: (caption: string) => void
}

export function GalleryCaptionEditor({
  imageId,
  caption,
  disabled = false,
  onCaptionChange,
}: GalleryCaptionEditorProps) {
  const colors = useThemedColors()
  const styles = createStyles(colors)
  const inputRef = useRef<TextInputInstance | null>(null)
  const persistedCaptionRef = useRef(String(caption ?? '').trim())
  const currentCaptionRef = useRef(caption)
  const requestVersionRef = useRef(0)
  const [{ status, version }, setSaveState] = useState<{ status: SaveStatus; version: number }>({
    status: 'idle',
    version: 0,
  })
  const savingRef = useRef(false)
  useEffect(() => () => { requestVersionRef.current += 1 }, [])

  currentCaptionRef.current = caption

  const persistCaption = useCallback(async () => {
    if (disabled || savingRef.current || !/^\d+$/.test(imageId)) return

    const normalizedCaption = String(currentCaptionRef.current ?? '').trim().slice(0, 500)
    if (normalizedCaption === persistedCaptionRef.current) {
      if (currentCaptionRef.current !== normalizedCaption) {
        onCaptionChange(normalizedCaption)
      }
      return
    }

    const requestVersion = requestVersionRef.current + 1
    requestVersionRef.current = requestVersion
    savingRef.current = true
    setSaveState({ status: 'saving', version: requestVersion })

    try {
      const response = await updateGalleryCaption(imageId, normalizedCaption)
      if (requestVersion !== requestVersionRef.current) return

      const savedCaption = typeof response?.caption === 'string'
        ? response.caption.slice(0, 500)
        : normalizedCaption
      persistedCaptionRef.current = savedCaption

      if (String(currentCaptionRef.current ?? '').trim() === normalizedCaption) {
        onCaptionChange(savedCaption)
        setSaveState({ status: 'saved', version: requestVersion })
      } else {
        setSaveState({ status: 'idle', version: requestVersion })
      }
    } catch {
      if (requestVersion === requestVersionRef.current) {
        setSaveState({ status: 'error', version: requestVersion })
      }
    } finally {
      if (requestVersion === requestVersionRef.current) savingRef.current = false
    }
  }, [disabled, imageId, onCaptionChange])

  const handleChangeText = useCallback((value: string) => {
    const nextCaption = value.slice(0, 500)
    currentCaptionRef.current = nextCaption
    onCaptionChange(nextCaption)
    setSaveState({ status: 'idle', version: requestVersionRef.current })
  }, [onCaptionChange])

  const statusMessage = status === 'saving'
    ? i18nT('travel:components.travel.gallery.GalleryCaptionEditor.sohranyaem_4b4b5e54')
    : status === 'saved'
      ? i18nT('travel:components.travel.gallery.GalleryCaptionEditor.sohraneno_3163b9b6')
      : status === 'error'
        ? i18nT('travel:components.travel.gallery.GalleryCaptionEditor.ne_sohraneno_povtorit_b0393149')
        : ''
  // React can batch a fast retry's saving → error into the previous error.
  // TalkBack needs help only if the live region's text didn't change.
  const previousStatusRef = useRef({ status, version, statusMessage })
  useEffect(() => {
    const previous = previousStatusRef.current
    previousStatusRef.current = { status, version, statusMessage }
    if (!statusMessage || (previous.status === status && previous.version === version)) return

    const repeatedError = status === 'error' && previous.status === 'error'
      && previous.statusMessage === statusMessage
    if (Platform.OS === 'ios' || (Platform.OS === 'android' && repeatedError)) {
      AccessibilityInfo.announceForAccessibility(statusMessage)
    }
  }, [status, version, statusMessage])

  const statusContent = (
    <View style={styles.statusRow}>
      {status === 'saving' ? <ActivityIndicator size="small" color={colors.primary} accessible={false} /> : null}
      <Text accessibilityLiveRegion={Platform.OS === 'ios' ? 'none' : 'polite'}
        style={status === 'saved' ? styles.savedText : status === 'error' ? styles.errorText : styles.helperText}
        testID={`gallery-caption-status-${imageId}`}>
        {statusMessage}
      </Text>
      {status === 'error' ? (
        <Pressable accessibilityRole="button" disabled={disabled}
          style={styles.retryButton}
          accessibilityLabel={i18nT('travel:components.travel.gallery.GalleryCaptionEditor.povtorit_sohranenie_podpisi_00534e9d')}
          onPress={() => { inputRef.current?.focus(); void persistCaption() }}
          testID={`gallery-caption-retry-${imageId}`}>
          <Text style={styles.helperText}>{i18nT('travel:components.travel.gallery.GalleryCaptionEditor.povtorit_sohranenie_podpisi_00534e9d')}</Text>
        </Pressable>
      ) : null}
      {status === 'idle' ? <Text style={styles.helperText}>{caption.length}/500</Text> : null}
    </View>
  )

  return (
    <KeyboardFieldGroup style={styles.container}>
      <TextInput
        ref={inputRef}
        value={caption}
        onChangeText={handleChangeText}
        onBlur={() => void persistCaption()}
        onSubmitEditing={() => void persistCaption()}
        placeholder={i18nT('travel:components.travel.gallery.GalleryCaptionEditor.chto_eto_za_mesto_0e282fd7')}
        placeholderTextColor={colors.textMuted}
        maxLength={500}
        multiline
        editable={!disabled && status !== 'saving'}
        accessibilityLabel={i18nT('travel:components.travel.gallery.GalleryCaptionEditor.podpis_k_fotografii_chto_eto_za_mesto_3e8434b3')}
        testID={`gallery-caption-input-${imageId}`}
        style={styles.input}
      />
      <View style={styles.footer}>{statusContent}</View>
    </KeyboardFieldGroup>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
  container: {
    gap: DESIGN_TOKENS.spacing.xxs,
    padding: DESIGN_TOKENS.spacing.sm,
    backgroundColor: colors.surface,
  },
  input: {
    minHeight: 48,
    maxHeight: 96,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: DESIGN_TOKENS.radii.sm,
    color: colors.text,
    backgroundColor: colors.backgroundSecondary,
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    textAlignVertical: 'top',
  },
  footer: {
    minHeight: 18,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.xxs,
    flexWrap: 'wrap',
  },
  retryButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: DESIGN_TOKENS.spacing.sm },
  helperText: {
    color: colors.textMuted,
    fontSize: DESIGN_TOKENS.typography.sizes.xs,
  },
  savedText: {
    color: colors.success,
    fontSize: DESIGN_TOKENS.typography.sizes.xs,
    fontWeight: '600',
  },
  errorText: {
    color: colors.danger,
    fontSize: DESIGN_TOKENS.typography.sizes.xs,
    fontWeight: '600',
  },
})
