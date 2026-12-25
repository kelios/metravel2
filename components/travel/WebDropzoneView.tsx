import React, { useCallback, useRef } from 'react';
import { ActivityIndicator, Pressable, View, Text } from 'react-native';
import type { DropzoneRootProps, useDropzone as UseDropzoneHook } from 'react-dropzone';
import Feather from '@expo/vector-icons/Feather';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import type { useThemedColors } from '@/hooks/useTheme';
import type { PhotoUploadSelection } from '@/hooks/usePhotoUpload';
import { WEB_IMAGE_PICK_MAX_MB, WEB_SUPPORTED_UPLOAD_EXTENSIONS } from '@/components/travel/gallery/utils';
import { translate as i18nT } from '@/i18n';
import { formatInteger } from '@/i18n/format';

// #1148: the factory receives the vendor hook from the sole deferred entry.
// Keep react-dropzone a type-only dependency here; the shared entry supplies
// the bound web control without introducing another async root.

export type WebDropzoneViewProps = {
  disabled: boolean;
  isMobileWeb: boolean;
  placeholder: string;
  maxSizeMB: number;
  colors: ReturnType<typeof useThemedColors>;
  styles: any;
  loading: boolean;
  uploadProgress: number;
  error: string | null;
  uploadMessage: string | null;
  hasValidImage: boolean;
  currentDisplayUrl: string | undefined;
  reportClientError: (message: string) => void;
  handleUploadImage: (file: File, selection: PhotoUploadSelection) => Promise<void>;
  captureWebSelection: () => PhotoUploadSelection;
  handleRemovePress: () => void;
  handleImageLoadCheck: (img: HTMLImageElement) => void;
  handleImageError: () => void;
};

export const createWebDropzoneView = (
  useDropzone: typeof UseDropzoneHook,
): React.FC<WebDropzoneViewProps> => {
  const WebDropzoneView: React.FC<WebDropzoneViewProps> = ({
  disabled, isMobileWeb, placeholder, maxSizeMB, colors, styles,
  loading, uploadProgress, error, uploadMessage, hasValidImage, currentDisplayUrl,
  reportClientError, handleUploadImage, captureWebSelection, handleRemovePress, handleImageLoadCheck, handleImageError,
}) => {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const pickMaxSizeMB = Math.max(maxSizeMB, WEB_IMAGE_PICK_MAX_MB);
  const dialogSelection = useRef<PhotoUploadSelection | null>(null);
  const cameraSelection = useRef<PhotoUploadSelection | null>(null);
  // react-dropzone composes these handlers before asynchronous file extraction
  // and passes the same persisted event to onDrop. No late capture is allowed.
  const eventSelections = useRef(new WeakMap<object, PhotoUploadSelection>());
  const uploadWebFile = useCallback(async (file: File | undefined, selection: PhotoUploadSelection | null) => {
    if (disabled || !file || !selection?.isCurrent()) return;
    await handleUploadImage(file, selection);
  }, [disabled, handleUploadImage]);

  const { getRootProps, getInputProps, isDragActive, open: openFilePicker } = useDropzone({
    onFileDialogOpen: () => { dialogSelection.current = captureWebSelection(); },
    onFileDialogCancel: () => { dialogSelection.current = null; },
    onDrop: async (acceptedFiles, rejectedFiles, event) => {
      const selection = event ? eventSelections.current.get(event) ?? null : null;
      if (event) eventSelections.current.delete(event);
      if (disabled || !selection?.isCurrent()) return;
      if (rejectedFiles.length > 0) {
        const codes = rejectedFiles[0].errors.map((item) => item.code);
        if (codes.includes('file-too-large')) {
          reportClientError(i18nT('shared:hooks.usePhotoUpload.fayl_slishkom_bolshoy_maksimalnyy_razmer_val_4f239ac1', {
            value1: formatInteger(maxSizeMB),
          }));
          return;
        }
        if (codes.includes('file-invalid-type')) {
          reportClientError(i18nT('shared:hooks.usePhotoUpload.nepodderzhivaemyy_format_razresheny_jpg_png__f81e3a7b'));
          return;
        }
        reportClientError(i18nT('shared:hooks.usePhotoUpload.proizoshla_oshibka_pri_zagruzke_cc3f9675'));
        return;
      }
      await uploadWebFile(acceptedFiles[0], selection);
    },
    // Тот же список расширений, что у галереи: обложка отклоняла .heics/.heifs,
    // которые галерея принимает — расхождение без причины (см. gallery/utils.ts).
    accept: { 'image/*': WEB_SUPPORTED_UPLOAD_EXTENSIONS },
    maxSize: pickMaxSizeMB * 1024 * 1024,
    multiple: false,
    disabled,
    noClick: isMobileWeb,
    noKeyboard: isMobileWeb,
    noDrag: isMobileWeb,
    // #1603: drop/dragover must not bubble out of the point-editor portal.
    // MarkersListComponent also listens for GPS photo-import on its panel.
    noDragEventsBubbling: true,
  });

  const handleCameraInputChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    const selection = cameraSelection.current;
    cameraSelection.current = null;
    event.currentTarget.value = '';
    void uploadWebFile(file, selection);
  }, [uploadWebFile]);

  const { onBeforeInput, ...rootProps } = getRootProps<DropzoneRootProps>({
    onDrop: event => { eventSelections.current.set(event, captureWebSelection()); },
  });
  const inputProps = getInputProps({
    onChange: event => {
      const selection = dialogSelection.current;
      dialogSelection.current = null;
      if (selection) eventSelections.current.set(event, selection);
    },
  });
  void onBeforeInput;

  const preview = hasValidImage ? (
    <View style={[styles.previewContainer, isMobileWeb && styles.mobileWebState]}>
      <img src={currentDisplayUrl} alt="" aria-hidden referrerPolicy="no-referrer" style={styles.previewBlur} />
      <img
        src={currentDisplayUrl} alt={i18nT('travel:components.travel.PhotoUploadWithPreview.predprosmotr_cd9c2eff')} referrerPolicy="no-referrer"
        style={styles.previewImage}
        onLoad={(e) => handleImageLoadCheck(e.currentTarget as HTMLImageElement)}
        onError={() => handleImageError()}
      />
      {!disabled && (
        <Pressable style={styles.removeButton} onPress={handleRemovePress} accessibilityLabel={i18nT('travel:components.travel.PhotoUploadWithPreview.udalit_izobrazhenie_0c6f4255')}>
          <Feather name="x" size={18} color={colors.textOnPrimary} />
        </Pressable>
      )}
    </View>
  ) : null;
  const replaceHint = hasValidImage && !loading && !isMobileWeb ? (
    <Text style={styles.placeholderSubtext}>
      {i18nT('travel:components.travel.PhotoUploadWithPreview.ili_nazhmite_dlya_vybora_fayla_8e7a14a9')}
    </Text>
  ) : null;
  const errorState = error ? (
    <View style={styles.errorContainer}>
      <Feather name="alert-circle" size={14} color={colors.danger} />
      <Text style={styles.errorText}>{error}</Text>
    </View>
  ) : null;

  const loadingState = loading ? (
    <View style={[styles.loadingContainer, isMobileWeb && styles.mobileWebState]}>
      <ActivityIndicator size="large" color={colors.primaryDark} />
      {uploadProgress > 0 && (
        <View style={styles.progressContainer}>
          <View style={[styles.progressBar, { width: `${uploadProgress}%` }]} />
          <Text style={styles.progressText}>{uploadProgress}%</Text>
        </View>
      )}
    </View>
  ) : null;

  if (isMobileWeb) {
    return (
      <View style={styles.container}>
        <input {...inputProps} data-testid="photo-upload-mobile-gallery-input" />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleCameraInputChange}
          disabled={disabled || loading}
          data-testid="photo-upload-mobile-camera-input"
          style={{ display: 'none' }}
        />
        <ButtonGroup>
          <Button
            variant="outline"
            onPress={() => { cameraSelection.current = captureWebSelection(); cameraInputRef.current?.click(); }}
            disabled={disabled || loading}
            label={i18nT('travel:components.travel.ImageGalleryComponent.sdelat_foto_79fec14d')}
            icon={<Feather name="camera" size={16} color={colors.text} />}
            testID="photo-upload-mobile-camera-button"
          />
          <Button
            variant="primary"
            onPress={openFilePicker}
            disabled={disabled}
            loading={loading}
            label={i18nT('travel:components.travel.ImageGalleryComponent.vybrat_iz_galerei_fbf8b2e6')}
            icon={<Feather name="image" size={16} color={colors.textOnPrimary} />}
            testID="photo-upload-mobile-gallery-button"
          />
        </ButtonGroup>
        {loadingState || preview}
        {replaceHint}
        {errorState}
        {uploadMessage && !error && (
          <View style={styles.successContainer}>
            <Feather name="check-circle" size={14} color={colors.success} />
            <Text style={styles.successText}>{uploadMessage}</Text>
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <div {...rootProps} style={{
        ...styles.dropzone,
        ...(isDragActive ? styles.dropzoneActive : {}),
        ...(disabled ? styles.dropzoneDisabled : {}),
      }}>
        <input {...inputProps} />
        {loading ? loadingState : hasValidImage ? (
          preview
        ) : (
          <View style={styles.placeholderContainer}>
            <Feather name="upload-cloud" size={40} color={colors.primaryDark} />
            <Text style={styles.placeholderText}>{placeholder}</Text>
            <Text style={styles.placeholderSubtext}>{i18nT('travel:components.travel.PhotoUploadWithPreview.ili_nazhmite_dlya_vybora_fayla_8e7a14a9')}</Text>
            <Text style={styles.placeholderHint}>{i18nT('travel:components.travel.PhotoUploadWithPreview.maks_razmer_3c63e70c', { value1: formatInteger(maxSizeMB) })}</Text>
          </View>
        )}
      </div>
      {replaceHint}
      {errorState}
      {uploadMessage && !error && (
        <View style={styles.successContainer}>
          <Feather name="check-circle" size={14} color={colors.success} />
          <Text style={styles.successText}>{uploadMessage}</Text>
        </View>
      )}
    </View>
  );
  };
  return WebDropzoneView;
};
