import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import KeyboardAvoidingContainer from '@/components/ui/KeyboardAvoidingContainer'
import KeyboardFormScrollView, { KeyboardFieldGroup } from '@/components/ui/KeyboardFormScrollView'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import IconButton from '@/components/ui/IconButton'
import ModalSafeArea from '@/components/ui/ModalSafeArea'
import ModalToastHost from '@/components/ui/ModalToastHost'
import MultiSelectField from '@/components/forms/MultiSelectField'
import PhotoUploadWithPreview from '@/components/travel/PhotoUploadWithPreview'
import { createPointCategory } from '@/api/misc'
import { requestPointCategoryDictionaryRefresh } from '@/utils/pointCategoryDictionaryQuery'
import { usePointCategoryCreateAllowed } from '@/hooks/usePointCategoryCreateAllowed'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import type { MarkerData } from '@/types/types'
import { translate as i18nT } from '@/i18n'

// Адрес точки на бэке — varchar(100). Режем на входе, а не молча на сохранении.
const MAX_ADDRESS_LENGTH = 100

export interface PointEditorSheetProps {
  visible: boolean
  marker: MarkerData | null
  index: number
  categoryTravelAddress: { id: number | string; name: string }[]
  onSave: (index: number, payload: { address: string; categories: number[]; image: string | null }) => void
  onRemove: (index: number) => void
  onClose: () => void
}

/**
 * #1040 — Полный редактор точки маршрута для native (Android).
 *
 * Раньше редактор точки жил только в web-only `components/map/EditMarkerModal`
 * (react-dom portal), поэтому на телефоне нельзя было задать КАТЕГОРИИ и ФОТО
 * точки — а без категорий бэкенд не пускает маршрут на модерацию. Здесь тот же
 * набор полей на кроссплатформенных примитивах (MultiSelectField →
 * SimpleMultiSelect, PhotoUploadWithPreview с веткой expo-image-picker).
 * Переиспользует i18n-ключи существующего web-редактора.
 */
export const PointEditorSheet = React.memo(function PointEditorSheet({
  visible,
  marker,
  index,
  categoryTravelAddress,
  onSave,
  onRemove,
  onClose,
}: PointEditorSheetProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])

  const [photoTimedOut, setPhotoTimedOut] = useState(false)
  const [address, setAddress] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const [image, setImage] = useState<string>('')
  const [extraCategories, setExtraCategories] = useState<{ id: string; name: string }[]>([])
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  // Пока фото точки загружается, адреса на сервере ещё нет: сохранение отдало бы
  // прежнее значение, а пришедший позже файл сервер удалил бы как лишний (#3213).
  const [photoUploading, setPhotoUploading] = useState(false)
  const cancelPhotoUploadRef = useRef<(() => void) | null>(null)
  const openPointRef = useRef<{ index: number; id: MarkerData['id'] } | null>(null)

  // Синхронизация с открытой точкой (в т.ч. при переключении между точками).
  useEffect(() => {
    if (!visible || !marker) {
      openPointRef.current = null
      setPhotoTimedOut(false)
      return
    }
    const previous = openPointRef.current
    openPointRef.current = { index, id: marker.id }
    if (previous && previous.index === index && (previous.id == null || previous.id === marker.id)) return
    setPhotoTimedOut(false)
    setAddress(marker.address || '')
    setCategories(Array.isArray(marker.categories) ? marker.categories.map((c) => String(c)) : [])
    setImage(marker.image || '')
    setExtraCategories([])
    setConfirmingRemove(false)
  }, [visible, marker, index])

  // Захватываем отмену именно этой сессии: поздний ответ старой точки
  // не должен вызвать setImage у следующей после remount загрузчика.
  useEffect(() => {
    const cancel = cancelPhotoUploadRef.current
    return () => cancel?.()
  }, [visible, marker?.id])

  const categoryItems = useMemo(() => {
    const base = (categoryTravelAddress || []).map((cat) => ({ ...cat, id: String(cat.id) }))
    const seen = new Set(base.map((c) => c.id))
    return [...base, ...extraCategories.filter((c) => !seen.has(c.id))]
  }, [categoryTravelAddress, extraCategories])

  // #4237: глобальную категорию создаёт только персонал — остальным действие не показываем.
  const allowCreateCategory = usePointCategoryCreateAllowed()
  const handleCreateCategory = useCallback(async (name: string): Promise<string> => {
    const created = await createPointCategory(name)
    const idStr = String(created.id)
    setExtraCategories((prev) => (prev.some((c) => c.id === idStr) ? prev : [...prev, { id: idStr, name: created.name }]))
    return idStr
  }, [])

  const requestClose = useCallback(() => {
    if (photoUploading) return
    onClose()
  }, [onClose, photoUploading])

  const handleSave = useCallback(() => {
    if (photoUploading) return
    onSave(index, {
      address: address.trim().slice(0, MAX_ADDRESS_LENGTH),
      categories: categories.map((c) => Number(c)).filter((n) => Number.isFinite(n)),
      image: image || null,
    })
    onClose()
  }, [address, categories, image, index, onClose, onSave, photoUploading])

  if (!visible || !marker) return null

  const coordsLabel = `${Number(marker.lat).toFixed(5)}, ${Number(marker.lng).toFixed(5)}`

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={requestClose} statusBarTranslucent>
      <ModalSafeArea testID="point-editor-safe-area">
        <KeyboardAvoidingContainer style={styles.flex}>
          <View style={styles.header}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {i18nT('map:components.map.EditMarkerModal.tochka_35020a41')}
              {index + 1}
            </Text>
            <Pressable
              onPress={requestClose}
              disabled={photoUploading}
              hitSlop={10}
              style={[styles.closeButton, photoUploading && styles.closeButtonDisabled]}
              accessibilityRole="button"
              accessibilityState={{ disabled: photoUploading }}
              accessibilityLabel={i18nT('common:action.cancel')}
              testID="travel-wizard.point-editor.close"
            >
              <Feather name="x" size={20} color={colors.text} />
            </Pressable>
          </View>

          <KeyboardFormScrollView
            style={styles.flex}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.helper}>
              {i18nT('map:components.map.EditMarkerModal.opishite_mesto_tak_chtoby_vy_sami_cherez_god_1d45d9bf')}
            </Text>

            <View style={styles.coordsRow}>
              <Feather name="map-pin" size={14} color={colors.textMuted} />
              <Text style={styles.coordsText}>{coordsLabel}</Text>
            </View>

            <KeyboardFieldGroup style={styles.field}>
              <Text style={styles.label}>
                {i18nT('map:components.map.EditMarkerModal.adres_tochki_cfb17459')}
              </Text>
              <TextInput
                value={address}
                onChangeText={(value) => setAddress(value.slice(0, MAX_ADDRESS_LENGTH))}
                maxLength={MAX_ADDRESS_LENGTH}
                style={styles.input}
                placeholder={i18nT('map:components.map.EditMarkerModal.naprimer_parkovka_u_ozera_sucha_b5fd5cc9')}
                placeholderTextColor={colors.textMuted}
                testID="travel-wizard.point-editor.address"
              />
              <Text style={styles.hint}>
                {i18nT('map:components.map.EditMarkerModal.mozhno_ostavit_adres_iz_karty_ili_sokratit_d_67e7e4c3')}
                {address.length}/{MAX_ADDRESS_LENGTH})
              </Text>
            </KeyboardFieldGroup>

            <View style={styles.field}>
              <Text style={styles.label}>
                {i18nT('map:components.map.EditMarkerModal.kategorii_tochki_cb4d4962')}
              </Text>
              <MultiSelectField
                items={categoryItems}
                value={categories}
                onChange={(selected) =>
                  setCategories(Array.isArray(selected) ? selected.map((s) => String(s)) : [])
                }
                labelField="name"
                valueField="id"
                allowCreate={allowCreateCategory}
                onCreateItem={handleCreateCategory}
                onOpen={requestPointCategoryDictionaryRefresh}
                createLabel={i18nT('map:components.map.EditMarkerModal.dobavit_kategoriyu_bb7b37c2')}
                placeholder={i18nT('map:components.map.EditMarkerModal.vyberite_de6e6bdc')}
                testID="travel-wizard.point-editor.categories"
              />
              <Text style={styles.hint}>
                {i18nT('map:components.map.EditMarkerModal.vyberite_kategorii_kotorye_opisyvayut_etu_to_ec75aa9d')}
              </Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>
                {i18nT('map:components.map.EditMarkerModal.izobrazhenie_tochki_d9618978')}
              </Text>
              {marker.id != null ? (
                <>
                  <PhotoUploadWithPreview
                    key={String(marker.id)}
                    collection="travelImageAddress"
                    idTravel={String(marker.id)}
                    oldImage={image}
                    onUpload={setImage}
                    onUploadStateChange={setPhotoUploading}
                    onUploadTimeoutChange={setPhotoTimedOut}
                    uploadCancelRef={cancelPhotoUploadRef}
                    placeholder={i18nT('map:components.map.EditMarkerModal.peretaschite_foto_tochki_marshruta_3a234cc4')}
                    maxSizeMB={10}
                  />
                  <Text style={styles.hint}>
                    {i18nT('map:components.map.EditMarkerModal.foto_pomozhet_puteshestvennikam_uznat_mesto__e45440f7')}
                  </Text>
                </>
              ) : (
                <Text style={styles.hint}>
                  {i18nT('map:components.map.EditMarkerModal.snachala_sohranite_marshrut_zatem_otkroyte_t_4fff3196')}
                </Text>
              )}
            </View>

            <View style={styles.removeBlock}>
              {confirmingRemove ? (
                <View style={styles.removeConfirm}>
                  <Text style={styles.removeConfirmText}>
                    {i18nT('map:components.map.EditMarkerModal.udalit_tochku_value1_iz_marshruta_eto_deystv_229ad7bd', {
                      value1: address || marker.address || i18nT('map:components.map.EditMarkerModal.etu_tochku_054e1134'),
                    })}
                  </Text>
                  <ButtonGroup align="end">
                    <Button
                      variant="ghost"
                      label={i18nT('common:action.cancel')}
                      onPress={() => setConfirmingRemove(false)}
                    />
                    <Button
                      variant="danger"
                      label={i18nT('map:components.map.EditMarkerModal.udalit_tochku_b058b974')}
                      onPress={() => {
                        // Фото удаляемой точки не должно прийти в редактор следующей (#3213).
                        cancelPhotoUploadRef.current?.()
                        onRemove(index)
                        onClose()
                      }}
                      testID="travel-wizard.point-editor.remove-confirm"
                    />
                  </ButtonGroup>
                </View>
              ) : (
                <Button
                  variant="danger-outline"
                  label={i18nT('map:components.map.EditMarkerModal.udalit_tochku_b058b974')}
                  icon={<Feather name="trash-2" size={16} color={colors.danger} />}
                  onPress={() => setConfirmingRemove(true)}
                  size="sm"
                  style={styles.removeButton}
                  testID="travel-wizard.point-editor.remove"
                />
              )}
            </View>
          </KeyboardFormScrollView>

          <View style={styles.footer}>
            {photoTimedOut ? (
              <View style={styles.photoError} testID="travel-wizard.point-editor.photo-timeout">
                <Text style={styles.photoErrorText} accessibilityRole="alert" accessibilityLiveRegion="polite">
                  {i18nT('travel:components.travel.stepRoute.PointEditorSheet.photoUploadTimeout')}
                </Text>
                <IconButton
                  icon={<Feather name="x" size={20} color={colors.danger} />}
                  label={i18nT('common:action.close')}
                  onPress={() => setPhotoTimedOut(false)}
                  testID="travel-wizard.point-editor.dismiss-photo-timeout"
                />
              </View>
            ) : null}
            {photoUploading ? (
              <View style={styles.uploadStateRow} testID="travel-wizard.point-editor.photo-uploading">
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.uploadStateText}>
                  {i18nT('travel:components.travel.stepRoute.PointEditorSheet.photoUploading')}
                </Text>
              </View>
            ) : null}
            <ButtonGroup align="end">
              {photoUploading ? (
                <Button
                  variant="ghost"
                  label={i18nT('travel:components.travel.stepRoute.PointEditorSheet.cancelPhotoUpload')}
                  onPress={() => cancelPhotoUploadRef.current?.()}
                  testID="travel-wizard.point-editor.cancel-photo-upload"
                />
              ) : null}
              <Button
                variant="primary"
                label={i18nT('map:components.map.EditMarkerModal.sohranit_4853bb8f')}
                onPress={handleSave}
                disabled={photoUploading}
                testID="travel-wizard.point-editor.save"
              />
            </ButtonGroup>
          </View>
        </KeyboardAvoidingContainer>
        <ModalToastHost visible={visible} />
      </ModalSafeArea>
    </Modal>
  )
})

export default PointEditorSheet

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    flex: { flex: 1 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerTitle: {
      flex: 1,
      fontSize: DESIGN_TOKENS.typography.sizes.lg,
      fontWeight: '700',
      color: colors.text,
    },
    closeButton: {
      minWidth: DESIGN_TOKENS.touchTarget.minHeight,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeButtonDisabled: { opacity: 0.4 },
    photoError: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      padding: DESIGN_TOKENS.spacing.sm,
      marginBottom: DESIGN_TOKENS.spacing.sm,
      backgroundColor: colors.dangerSoft,
      borderRadius: DESIGN_TOKENS.radii.sm,
    },
    photoErrorText: {
      flex: 1,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      lineHeight: 20,
      color: colors.danger,
    },
    uploadStateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    uploadStateText: {
      flex: 1,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.text,
      lineHeight: 20,
    },
    content: {
      padding: DESIGN_TOKENS.spacing.md,
      gap: DESIGN_TOKENS.spacing.lg,
      paddingBottom: DESIGN_TOKENS.spacing.xxl,
    },
    helper: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.textMuted,
      lineHeight: 20,
    },
    coordsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
    },
    coordsText: {
      flex: 1,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.textMuted,
    },
    field: { gap: DESIGN_TOKENS.spacing.xs },
    label: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '600',
      color: colors.text,
    },
    input: {
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: DESIGN_TOKENS.radii.md,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
      fontSize: DESIGN_TOKENS.typography.sizes.md,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    hint: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.textMuted,
      lineHeight: 16,
    },
    removeButton: { alignSelf: 'flex-start' },
    removeBlock: { marginTop: DESIGN_TOKENS.spacing.md },
    removeConfirm: {
      gap: DESIGN_TOKENS.spacing.sm,
      padding: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.md,
      borderWidth: 1,
      borderColor: colors.danger,
    },
    removeConfirmText: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.text,
      lineHeight: 20,
    },
    footer: {
      padding: DESIGN_TOKENS.spacing.md,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.background,
    },
  })
