import { renderLocalizedText } from '@/i18n/richText'
import React from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { translate as i18nT } from '@/i18n'

// RNW переносит в DOM только `dataSet`: сырой `data-*` на `View` до страницы не доходит.
const DROPZONE_HOVER_MARKER = { dataSet: { galleryDropzone: 'true' } }


const swallowDropEvent = (event: React.DragEvent) => {
  event.preventDefault()
  event.stopPropagation()
}

export const DISABLED_DROPZONE_PROPS = {
  'aria-disabled': true,
  onDragOver: swallowDropEvent,
  onDrop: swallowDropEvent,
}

export type GalleryControlsStyles = {
  container: any
  headerContainer: any
  titleRow: any
  galleryTitle: any
  imageCount: any
  highlight: any
  dropzone: any
  activeDropzone: any
  dropzoneText: any
  mobileUploadActions: any
  batchProgressContainer: any
  batchProgressBar: any
  batchProgressFill: any
  batchProgressText: any
  errorBanner: any
  errorBannerText: any
  batchActionsRow: any
  batchActionButton: any
  batchDeleteButton: any
  batchActionButtonText: any
}

type FileTargetProps = {
  styles: GalleryControlsStyles
  colors: any
  isMobileWeb: boolean
  isUploading: boolean
  isDragActive?: boolean
  dropzone?: { rootProps: React.HTMLAttributes<HTMLDivElement>; tabIndex?: 0 | -1 }
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>
}

// Keep the picker separate from the action buttons so resetting file state
// never remounts the controls an author is using.
export const GalleryFileTarget = ({
  styles, colors, isMobileWeb, isUploading, isDragActive, dropzone, inputProps,
}: FileTargetProps) => isMobileWeb ? <input {...inputProps} /> : (
  <div
    {...dropzone?.rootProps}
    tabIndex={dropzone?.tabIndex}
    style={{ width: '100%', display: 'flex' }}
  >
    <input {...inputProps} />
    <View
      style={[
        styles.dropzone,
        isDragActive && styles.activeDropzone,
        {
          backgroundColor: colors.backgroundSecondary,
          borderColor: colors.primary,
        },
      ]}
      // Маркер hover-правила зоны в `app/global.css` (#2036); ветка только web.
      {...(!isUploading && DROPZONE_HOVER_MARKER)}
    >
      {isUploading ? <ActivityIndicator color={colors.primary} /> : (
        <Text style={[styles.dropzoneText, { color: colors.textMuted }]}>
          {isDragActive ? i18nT('travel:components.travel.gallery.GalleryControls.otpustite_fayly_5db5ec62') : i18nT('travel:components.travel.gallery.GalleryControls.peretaschite_syuda_izobrazheniya_261e6560')}
        </Text>
      )}
    </View>
  </div>
)

export const GalleryControls: React.FC<FileTargetProps & {
  fileTarget?: React.ReactElement
  imagesCount: number
  confirmedCount?: number
  maxImages: number
  /**
   * Занят только выбор файлов, тогда как съёмка доступна. Нужен состоянию, где
   * dropzone-чанк ещё грузится: его input не готов, а камера работает — её
   * input принадлежит ImageGallery. По умолчанию повторяет isUploading.
   */
  isSelectBusy?: boolean
  batchUploadProgress: { current: number; total: number } | null
  hasErrors: boolean
  selectableCount: number
  selectedCount: number
  allSelected: boolean
  onSelectFromGallery: () => void
  onTakePhoto: () => void
  onToggleSelectAll: () => void
  onDeleteSelected: () => void
}> = ({
  styles,
  colors,
  imagesCount,
  confirmedCount,
  maxImages,
  isMobileWeb,
  isDragActive,
  isUploading,
  isSelectBusy,
  fileTarget,
  dropzone,
  inputProps,
  batchUploadProgress,
  hasErrors,
  selectableCount,
  selectedCount,
  allSelected,
  onSelectFromGallery,
  onTakePhoto,
  onToggleSelectAll,
  onDeleteSelected,
}) => {
  const target = fileTarget ?? (
    <GalleryFileTarget
      styles={styles} colors={colors} isMobileWeb={isMobileWeb} isUploading={isUploading}
      isDragActive={isDragActive} dropzone={dropzone} inputProps={inputProps}
    />
  )
  return (
    <>
      <View style={[styles.headerContainer, { borderBottomColor: colors.borderLight }]}
      >
        <View style={styles.titleRow}>
          <Feather name="camera" size={20} color={colors.text} />
          <Text style={[styles.galleryTitle, { color: colors.text }]}>{i18nT('travel:components.travel.gallery.GalleryControls.galereya_16f9feaf')}</Text>
        </View>
        <Text style={[styles.imageCount, { color: colors.textMuted }]}>
          {renderLocalizedText(i18nT('travel:components.travel.gallery.GalleryControls.zagruzheno_4681bcc7'), { value1: <Text style={[styles.highlight, { color: colors.primaryText }]}>{confirmedCount ?? imagesCount}</Text>, value2: maxImages })}</Text>
      </View>

      {selectableCount > 0 ? (
        <View style={styles.batchActionsRow}>
          <Pressable
            onPress={onToggleSelectAll}
            style={styles.batchActionButton}
            accessibilityRole="button"
            testID="gallery-select-all-button"
          >
            <Feather
              name={allSelected ? 'square' : 'check-square'}
              size={16}
              color={colors.text}
            />
            <Text style={[styles.batchActionButtonText, { color: colors.text }]}>
              {allSelected
                ? i18nT('travel:components.travel.gallery.GalleryControls.deselectAll')
                : i18nT('travel:components.travel.gallery.GalleryControls.selectAll')}
            </Text>
          </Pressable>

          {selectedCount > 0 ? (
            <Pressable
              onPress={onDeleteSelected}
              style={[styles.batchActionButton, styles.batchDeleteButton]}
              accessibilityRole="button"
              testID="gallery-delete-selected-button"
            >
              <Feather name="trash-2" size={16} color={colors.danger} />
              <Text style={[styles.batchActionButtonText, { color: colors.danger }]}>
                {i18nT('travel:components.travel.gallery.GalleryControls.deleteSelected', { value1: selectedCount })}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {isMobileWeb ? (
        imagesCount < maxImages ? (
          <>
            {target}
            <ButtonGroup style={styles.mobileUploadActions}>
              <Button
                variant="outline"
                onPress={onTakePhoto}
                disabled={isUploading}
                label={i18nT('travel:components.travel.ImageGalleryComponent.sdelat_foto_79fec14d')}
                icon={<Feather name="camera" size={16} color={colors.text} />}
                testID="gallery-mobile-camera"
              />
              <Button
                variant="primary"
                onPress={onSelectFromGallery}
                disabled={isSelectBusy ?? isUploading}
                loading={isSelectBusy ?? isUploading}
                label={i18nT('travel:components.travel.ImageGalleryComponent.vybrat_iz_galerei_fbf8b2e6')}
                icon={<Feather name="image" size={16} color={colors.textOnPrimary} />}
                testID="gallery-mobile-pick"
              />
            </ButtonGroup>
          </>
        ) : null
      ) : (
        target
      )}

      {batchUploadProgress && (
        <View
          style={[
            styles.batchProgressContainer,
            {
              backgroundColor: colors.infoSoft,
              borderColor: colors.infoLight,
            },
          ]}
        >
          <View style={[styles.batchProgressBar, { backgroundColor: colors.infoLight }]}>
            <View
              style={[
                styles.batchProgressFill,
                {
                  width: `${(batchUploadProgress.current / batchUploadProgress.total) * 100}%`,
                  backgroundColor: colors.info,
                },
              ]}
            />
          </View>
          <Text style={[styles.batchProgressText, { color: colors.infoDark }]}
          >
            {i18nT('travel:components.travel.gallery.GalleryControls.zagruzka_aefa6291', { value1: batchUploadProgress.current, value2: batchUploadProgress.total })}</Text>
        </View>
      )}

      {hasErrors && (
        <View
          style={[
            styles.errorBanner,
            {
              backgroundColor: colors.warningSoft,
              borderColor: colors.warningLight,
            },
          ]}
        >
          <Feather name="alert-triangle" size={18} color={colors.warningDark} />
          <Text style={[styles.errorBannerText, { color: colors.warningDark }]}
          >
            {i18nT('travel:components.travel.gallery.GalleryControls.nekotorye_izobrazheniya_ne_udalos_zagruzit_u_81ccc07b')}</Text>
        </View>
      )}
    </>
  )
}
