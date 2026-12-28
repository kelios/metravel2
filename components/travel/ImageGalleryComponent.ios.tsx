import { renderLocalizedText } from '@/i18n/richText'
// components/travel/ImageGalleryComponent.ios.tsx
import React, { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import * as ImagePicker from 'expo-image-picker';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { confirmAction } from '@/utils/confirmAction';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import ImageCardMedia from '@/components/ui/ImageCardMedia';
import { ShimmerOverlay } from '@/components/ui/ShimmerOverlay';
import { deleteImage } from '@/api/misc';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { compressTravelPhoto } from '@/utils/imageCompressor';
import { UploadProgressBar } from '@/components/ui/UploadProgressBar';
import { useGalleryOwner, useGalleryUploads } from '@/components/travel/gallery/useGalleryUploads';
import { getGalleryOrderId, mergeGallerySlots } from '@/components/travel/gallery/galleryUpload';
import { GalleryUploadFailure } from '@/components/travel/gallery/GalleryUploadFailure';
import type { GalleryItem, ImageGalleryComponentProps } from '@/components/travel/gallery/types';
import { GalleryCaptionEditor } from '@/components/travel/gallery/GalleryCaptionEditor';
import { isBackendImageId, ensureAbsoluteUrl } from '@/components/travel/gallery/utils';
import { restoreGalleryOrder, useGalleryOrderPersistence } from '@/components/travel/gallery/useGalleryOrderPersistence';
import { translate as i18nT } from '@/i18n'
import { showToast } from '@/utils/toast'


const NativeGallery: React.FC<ImageGalleryComponentProps & { session: string | null }> = ({
  session,
  collection,
  idTravel,
  initialImages,
  maxImages = 10,
  onChange,
  resolveTravelId,
}) => {
  const colors = useThemedColors();

  const [images, setImages] = useState<GalleryItem[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const picking = useRef(false);
  const confirmed = images.filter(item => item.url && !item.isUploading);
  const lastReportedUrlsRef = useRef<string>('');
  const imagesRef = useRef<GalleryItem[]>([]);
  useLayoutEffect(() => {
    imagesRef.current = images;
  }, [images]);

  // #3215: порядок, выставленный в приложении, сохраняется тем же хуком, что на web.
  const { scheduleOrderSave } = useGalleryOrderPersistence<GalleryItem>({
    collection,
    travelId: idTravel,
    getItems: useCallback(() => imagesRef.current, []),
    getBackendId: getGalleryOrderId,
    onRollback: useCallback((order: GalleryItem[]) => {
      setImages((prev) => restoreGalleryOrder(prev, order, (img) => img.id));
    }, []),
  });

  useEffect(() => {
    const normalizedInitialImages = Array.isArray(initialImages)
      ? initialImages.map((img) => ({ ...img, url: ensureAbsoluteUrl(img.url) }))
      : [];
    setImages(prev => mergeGallerySlots(prev, normalizedInitialImages, idTravel));
    setIsInitialLoading(false);
  }, [idTravel, initialImages]);

  useEffect(() => {
    if (!onChange) return;
    const items = images
      .map((img) => ({ id: img.id, url: img.url, caption: img.caption ?? '' }))
      .filter((img) => typeof img.url === 'string' && img.url.trim().length > 0);
    const signature = items.map((img) => `${String(img.id ?? '')}:${img.url}:${img.caption}`).join('|');
    if (signature === lastReportedUrlsRef.current) return;
    lastReportedUrlsRef.current = signature;
    onChange(items);
  }, [images, onChange]);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const present = new Set(images.map((img) => img.id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (present.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [images]);

  const uploads = useGalleryUploads<ImagePicker.ImagePickerAsset>({
    session, collection, idTravel, resolveTravelId, maxImages, images, setImages, scheduleOrderSave,
    prepare: async asset => {
      if (!asset.uri?.trim()) throw new Error('Missing image URI');
      const compressed = await compressTravelPhoto(asset.uri);
      // Android providers may report zero for unknown size. A decoded photo is usable.
      if (asset.fileSize === 0 && !compressed.width) throw new Error('Empty image asset');
      const uri = compressed.uri || asset.uri;
      const name = uri.split('/').pop() || 'image.jpg';
      const extension = /\.(\w+)$/.exec(name)?.[1].toLowerCase();
      const type = extension && extension !== 'jpg' ? `image/${extension}` : 'image/jpeg';
      return { uri, name, type } as unknown as Blob;
    },
  });
  const isUploading = !!uploads.progress;

  const pick = async (camera: boolean, replacement?: GalleryItem) => {
    if (picking.current || isUploading || !uploads.current()) return;
    if (!replacement && images.length >= maxImages) return;
    picking.current = true;
    try {
      if (camera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (!uploads.current()) return;
        if (status !== 'granted') {
          void showToast({
            type: 'info',
            text1: i18nT('travel:components.travel.ImageGalleryComponent.permissionTitle'),
            text2: i18nT('travel:components.travel.ImageGalleryComponent.cameraPermissionMessage'),
            position: 'bottom',
          });
          return;
        }
      }
      const result = camera
        ? await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsMultipleSelection: !replacement,
            orderedSelection: !replacement,
            quality: 0.8,
            exif: false,
            selectionLimit: replacement ? 1 : maxImages - images.length,
          });
      if (uploads.current() && !result.canceled && result.assets.length) {
        await uploads.submit(replacement || camera ? result.assets.slice(0, 1) : result.assets, replacement);
      }
    } catch {
      if (uploads.current()) void showToast({
        type: 'error',
        text1: i18nT('travel:components.travel.ImageGalleryComponent.errorTitle'),
        text2: camera
          ? i18nT('travel:components.travel.ImageGalleryComponent.takePhotoFailed')
          : i18nT('travel:components.travel.ImageGalleryComponent.selectImagesFailed'),
        position: 'bottom',
      });
    } finally {
      picking.current = false;
    }
  };

  const handleDeleteImage = (imageId: string) => {
    setSelectedImageId(imageId);
    setDialogVisible(true);
  };

  const handleToggleSelect = useCallback((imageId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(imageId)) next.delete(imageId);
      else next.add(imageId);
      return next;
    });
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      if (confirmed.length > 0 && confirmed.every((img) => prev.has(img.id))) {
        return new Set();
      }
      return new Set(confirmed.map((img) => img.id));
    });
  }, [confirmed]);

  const deleteImageById = useCallback(
    async (imageId: string) => {
      const imageToDelete = images.find((img) => img.id === imageId);
      if (imageToDelete && isBackendImageId(imageToDelete.id)) {
        await deleteImage(imageToDelete.id);
      }
      setImages((prev) => prev.filter((img) => img.id !== imageId));
    },
    [images],
  );

  const performDeleteSelected = useCallback(async () => {
    const ids = Array.from(selectedIds);
    try {
      for (const id of ids) {
        await deleteImageById(id);
      }
    } catch (error) {
      void showToast({
        type: 'error',
        text1: i18nT('travel:components.travel.ImageGalleryComponent.errorTitle'),
        text2: i18nT('travel:components.travel.ImageGalleryComponent.deleteFailed'),
        position: 'bottom',
      });
      console.error('Error deleting images:', error);
    } finally {
      setSelectedIds(new Set());
    }
  }, [deleteImageById, selectedIds]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    // #2127: вопрос — через общий confirmAction (на iOS — системный Alert).
    void confirmAction({
      title: i18nT('travel:components.travel.ImageGalleryComponent.batchDeleteTitle'),
      message: i18nT('travel:components.travel.ImageGalleryComponent.batchDeleteMessage', { value1: selectedIds.size }),
      confirmText: i18nT('common:action.delete'),
      cancelText: i18nT('common:action.cancel'),
    }).then((confirmed) => {
      if (confirmed) void performDeleteSelected();
    });
  }, [performDeleteSelected, selectedIds.size]);

  const handleMoveImage = useCallback((imageId: string, direction: -1 | 1) => {
    const current = imagesRef.current;
    const fromIndex = current.findIndex((img) => img.id === imageId);
    if (fromIndex < 0) return;

    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= current.length) return;

    const next = [...current];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    imagesRef.current = next;
    setImages(next);
    scheduleOrderSave(current);
  }, [scheduleOrderSave]);

  const handleCaptionChange = useCallback((imageId: string, caption: string) => {
    setImages((prev) => prev.map((img) => (
      img.id === imageId ? { ...img, caption } : img
    )));
  }, []);

  const confirmDeleteImage = async () => {
    if (!selectedImageId) return;
    const imageToDelete = images.find((img) => img.id === selectedImageId);
    try {
      if (imageToDelete && isBackendImageId(imageToDelete.id)) {
        await deleteImage(imageToDelete.id);
      }
      setImages((prev) => prev.filter((img) => img.id !== selectedImageId));
    } catch (error) {
      void showToast({
        type: 'error',
        text1: i18nT('travel:components.travel.ImageGalleryComponent.errorTitle'),
        text2: i18nT('travel:components.travel.ImageGalleryComponent.deleteFailed'),
        position: 'bottom',
      });
      console.error('Error deleting image:', error);
    } finally {
      setDialogVisible(false);
      setSelectedImageId(null);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.headerContainer}>
        <View style={styles.titleRow}>
          <Feather name="camera" size={20} color={colors.text} />
          <Text style={[styles.galleryTitle, { color: colors.text }]}>{i18nT('travel:components.travel.ImageGalleryComponent.galereya_394a39e3')}</Text>
        </View>
        <Text style={[styles.imageCount, { color: colors.textMuted }]}>
          {renderLocalizedText(i18nT('travel:components.travel.ImageGalleryComponent.zagruzheno_3283e913'), { value1: <Text style={[styles.highlight, { color: colors.primaryText }]}>{confirmed.length}</Text>, value2: maxImages })}</Text>
      </View>

      {images.length < maxImages && (
        <ButtonGroup style={styles.buttonContainer}>
          <Button
            onPress={() => void pick(true)}
            variant="outline"
            disabled={isUploading}
            testID="gallery-ios.camera"
            accessibilityLabel={i18nT('travel:components.travel.ImageGalleryComponent.sdelat_foto_79fec14d')}
            label={i18nT('travel:components.travel.ImageGalleryComponent.sdelat_foto_79fec14d')}
            icon={<Feather name="camera" size={16} color={colors.text} />}
          />
          <Button
            onPress={() => void pick(false)}
            variant="primary"
            disabled={isUploading}
            loading={isUploading}
            testID="gallery-ios.pick"
            accessibilityLabel={i18nT('travel:components.travel.ImageGalleryComponent.vybrat_iz_galerei_fbf8b2e6')}
            label={i18nT('travel:components.travel.ImageGalleryComponent.vybrat_iz_galerei_fbf8b2e6')}
            icon={<Feather name="image" size={16} color={colors.textOnPrimary} />}
          />
        </ButtonGroup>
      )}

      {confirmed.length > 0 && !isInitialLoading ? (
        <View style={styles.batchActionsRow}>
          <TouchableOpacity
            onPress={handleToggleSelectAll}
            style={[styles.batchActionButton, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            testID="gallery-ios.select-all"
          >
            <Feather
              name={confirmed.every((img) => selectedIds.has(img.id)) ? 'square' : 'check-square'}
              size={16}
              color={colors.text}
            />
            <Text style={[styles.batchActionButtonText, { color: colors.text }]}>
              {confirmed.every((img) => selectedIds.has(img.id))
                ? i18nT('travel:components.travel.ImageGalleryComponent.deselectAll')
                : i18nT('travel:components.travel.ImageGalleryComponent.selectAll')}
            </Text>
          </TouchableOpacity>

          {selectedIds.size > 0 ? (
            <TouchableOpacity
              onPress={handleDeleteSelected}
              style={[styles.batchActionButton, { borderColor: colors.danger, backgroundColor: colors.dangerSoft }]}
              testID="gallery-ios.delete-selected"
            >
              <Feather name="trash-2" size={16} color={colors.danger} />
              <Text style={[styles.batchActionButtonText, { color: colors.danger }]}>
                {i18nT('travel:components.travel.ImageGalleryComponent.deleteSelected', { value1: selectedIds.size })}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {isInitialLoading ? (
        <View style={styles.loader}>
          <ShimmerOverlay />
        </View>
      ) : images.length > 0 ? (
        <View style={styles.galleryGrid}>
          {images.map((image, index) => image.failure ? (
            <GalleryUploadFailure
              key={image.id} item={image} position={index + 1}
              recovery={{
                busy: isUploading,
                retry: uploads.retry,
                replace: item => void pick(false, item),
                dismiss: uploads.dismiss,
              }}
            />
          ) : (
            <View
              key={`${image.id}:${image.url}:${index}`}
              style={[styles.imageCard, selectedIds.has(image.id) && { borderWidth: 2, borderColor: colors.primary }]}
            >
              <View style={[styles.imageFrame, { backgroundColor: colors.surfaceMuted }]}>
                {image.isUploading ? (
                  <ShimmerOverlay />
                ) : (
                  <>
                  <ImageCardMedia
                    src={image.url}
                    fit="contain"
                    blurBackground
                    loading="lazy"
                    alt={i18nT('travel:components.travel.gallery.GalleryGrid.izobrazhenie_galerei_value1_57b84c61', { value1: index + 1 })}
                    style={styles.image}
                  />
                  <TouchableOpacity
                    onPress={() => handleToggleSelect(image.id)}
                    style={[
                      styles.selectCheckbox,
                      { backgroundColor: selectedIds.has(image.id) ? colors.primary : colors.overlay },
                    ]}
                    testID={`gallery-ios.select:${image.id}`}
                    accessibilityLabel={i18nT('travel:components.travel.ImageGalleryComponent.selectPhoto')}
                  >
                    <Feather name="check" size={20} color={selectedIds.has(image.id) ? colors.textInverse : 'transparent'} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDeleteImage(image.id)}
                    style={[styles.deleteButton, { backgroundColor: colors.danger }]}
                    testID={`gallery-ios.delete:${image.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('travel:components.travel.gallery.DeleteAction.udalit_foto_0125fa97')}
                  >
                    <Feather name="x" size={18} color={colors.textOnPrimary} />
                  </TouchableOpacity>
                  <View style={styles.moveControls}>
                    <TouchableOpacity
                      onPress={() => handleMoveImage(image.id, -1)}
                      style={[styles.moveButton, { backgroundColor: colors.overlay }, index === 0 && styles.moveButtonDisabled]}
                      disabled={index === 0}
                      testID={`gallery-ios.move-left:${image.id}`}
                      accessibilityLabel={i18nT('travel:components.travel.ImageGalleryComponent.peremestit_foto_levee_4a235bb8')}
                    >
                      <Feather
                        name="arrow-left"
                        size={16}
                        color={index === 0 ? colors.textMuted : colors.textOnDark}
                        testID={`gallery-ios.move-left-icon:${image.id}`}
                      />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleMoveImage(image.id, 1)}
                      style={[
                        styles.moveButton,
                        { backgroundColor: colors.overlay },
                        index === images.length - 1 && styles.moveButtonDisabled,
                      ]}
                      disabled={index === images.length - 1}
                      testID={`gallery-ios.move-right:${image.id}`}
                      accessibilityLabel={i18nT('travel:components.travel.ImageGalleryComponent.peremestit_foto_pravee_85b5a0ad')}
                    >
                      <Feather
                        name="arrow-right"
                        size={16}
                        color={index === images.length - 1 ? colors.textMuted : colors.textOnDark}
                        testID={`gallery-ios.move-right-icon:${image.id}`}
                      />
                    </TouchableOpacity>
                  </View>
                  </>
                )}
              </View>
              {!image.isUploading ? (
                <GalleryCaptionEditor
                  imageId={image.id}
                  caption={image.caption ?? ''}
                  disabled={!isBackendImageId(image.id)}
                  onCaptionChange={(caption) => handleCaptionChange(image.id, caption)}
                />
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.noImagesText, { color: colors.textMuted }]}>{i18nT('travel:components.travel.ImageGalleryComponent.net_zagruzhennyh_izobrazheniy_c0f0d207')}</Text>
      )}

      {uploads.progress && (
        <View style={[styles.uploadingOverlay, { backgroundColor: colors.overlay }]}>
          <ActivityIndicator size="large" color={colors.textInverse} />
          <UploadProgressBar
            progress={uploads.progress.fraction}
            label={i18nT('common:gallery.processing', { current: uploads.progress.current, total: uploads.progress.total })}
            visible
          />
        </View>
      )}

      <ConfirmDialog
        visible={dialogVisible}
        onClose={() => setDialogVisible(false)}
        onConfirm={confirmDeleteImage}
        title={i18nT('travel:components.travel.ImageGalleryComponent.udalenie_izobrazheniya_fe89ef6a')}
        message={i18nT('travel:components.travel.ImageGalleryComponent.vy_uvereny_chto_hotite_udalit_eto_izobrazhen_c41049cb')}
        confirmText={i18nT('common:action.delete')}
        cancelText={i18nT('common:action.cancel')}
      />
    </View>
  );
};

export default function ImageGalleryComponentIOS(props: ImageGalleryComponentProps) {
  const { key, session } = useGalleryOwner(props);
  return <NativeGallery key={key} session={session} {...props} />;
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: DESIGN_TOKENS.spacing.xl,
    paddingHorizontal: DESIGN_TOKENS.spacing.xxs,
    width: '100%',
  },
  headerContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: DESIGN_TOKENS.spacing.sm,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  galleryTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  imageCount: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
  },
  highlight: {
    fontWeight: 'bold',
  },
  buttonContainer: {
    marginBottom: DESIGN_TOKENS.spacing.lg,
  },
  batchActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.sm,
    marginBottom: DESIGN_TOKENS.spacing.md,
  },
  batchActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.xs,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
    borderRadius: DESIGN_TOKENS.radii.md,
    borderWidth: 1,
    minHeight: 44,
  },
  batchActionButtonText: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    fontWeight: '600',
  },
  selectCheckbox: {
    position: 'absolute',
    top: 5,
    left: 5,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  galleryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: DESIGN_TOKENS.spacing.md,
  },
  imageCard: {
    width: '100%',
    borderRadius: 10,
    overflow: 'hidden',
  },
  imageFrame: {
    width: '100%',
    aspectRatio: 1,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  deleteButton: {
    position: 'absolute',
    top: 5,
    right: 5,
    backgroundColor: 'rgba(255, 0, 0, 0.8)',
    borderRadius: 22,
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  moveControls: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    flexDirection: 'row',
    gap: 6,
  },
  moveButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moveButtonDisabled: {
    opacity: 0.45,
  },
  noImagesText: {
    textAlign: 'center',
    fontSize: DESIGN_TOKENS.typography.sizes.md,
    marginTop: DESIGN_TOKENS.spacing.xl,
  },
  loader: {
    marginTop: DESIGN_TOKENS.spacing.xl,
  },
  uploadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
  },
  uploadingText: {
    marginTop: DESIGN_TOKENS.spacing.md,
    fontSize: DESIGN_TOKENS.typography.sizes.md,
  },
});
