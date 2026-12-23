import type { Travel } from '@/types/types';
import type { SupportedLocale } from '@/i18n/config';
import React, { Suspense } from 'react';
import { Platform, View } from 'react-native';
import FullscreenGalleryDirect from '@/components/travel/FullscreenGallery';

type GalleryImage = Record<string, any>;

const getFullscreenGallery = () =>
  Platform.OS !== 'web'
    ? FullscreenGalleryDirect
    : (() => null);

const getSliderComponent = (): React.ComponentType<any> =>
  Platform.OS === 'web'
    ? (require('@/components/travel/Slider.web').default as React.ComponentType<any>)
    : require('@/components/travel/Slider').default;

const ABSOLUTE_FILL_STYLE = {
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
} as any;

const shouldShowHeroSliderArrows = (isMobile: boolean) =>
  Platform.OS === 'web' || !isMobile;
const shouldHideHeroSliderArrowsOnMobile = Platform.OS !== 'web';
const noop = () => {};

export default function TravelHeroInteractiveSlider({
  galleryImages,
  isMobile,
  aspectRatio,
  preloadCount,
  controlsVisible = true,
  firstImagePreloaded,
  onFirstImageLoad,
  onImagePress,
  onIndexChanged,
  onInteractionStart: _onInteractionStart,
  visible = true,
  fullscreenVisible = false,
  fullscreenIndex = 0,
  onCloseFullscreen,
  skipFirstSlideImage = false,
  safetyAuthorId,
  authorName,
}: {
  galleryImages: GalleryImage[];
  photoArticle?: Pick<Travel, 'slug' | 'publication_status' | 'publish' | 'moderation'>;
  isMobile: boolean;
  aspectRatio: number;
  preloadCount: number;
  controlsVisible?: boolean;
  firstImagePreloaded: boolean;
  firstImageSrc?: string;
  onFirstImageLoad: () => void;
  onImagePress: (index: number) => void;
  onIndexChanged?: (index: number) => void;
  onInteractionStart?: () => void;
  visible?: boolean;
  fullscreenVisible?: boolean;
  fullscreenIndex?: number;
  onCloseFullscreen?: () => void;
  skipFirstSlideImage?: boolean;
  /** Автор травела — автор его фото для жалобы в fullscreen (#2133). */
  safetyAuthorId?: number | string | null;
  authorName?: string | null;
  authoredLocale?: SupportedLocale;
}) {
  const Slider = getSliderComponent();
  const FullscreenGallery = getFullscreenGallery();

  return (
    <>
      {visible ? (
        <View style={ABSOLUTE_FILL_STYLE} collapsable={false}>
          <Slider
            images={galleryImages}
            showArrows={shouldShowHeroSliderArrows(isMobile)}
            controlsVisible={controlsVisible}
            hideArrowsOnMobile={shouldHideHeroSliderArrowsOnMobile}
            showDots={isMobile}
            autoPlay={false}
            preloadCount={preloadCount}
            blurBackground
            aspectRatio={aspectRatio}
            contentAspectRatio={aspectRatio}
            fillContainer
            fit="contain"
            onFirstImageLoad={onFirstImageLoad}
            firstImagePreloaded={firstImagePreloaded}
            onImagePress={onImagePress}
            onIndexChanged={onIndexChanged}
            showCaption={false}
            {...(Platform.OS === 'web' ? { onInteractionStart: _onInteractionStart } : null)}
            skipFirstSlideImage={skipFirstSlideImage}
          />
        </View>
      ) : null}

      {Platform.OS !== 'web' && galleryImages.length > 0 ? (
        <Suspense fallback={null}>
          <FullscreenGallery
            visible={fullscreenVisible}
            images={galleryImages
              .filter((img) => !!img.url)
              .map((img) => ({
                url: img.url!,
                id: typeof img.photoId === 'number' ? img.photoId : undefined,
                caption: typeof img.caption === 'string' ? img.caption : '',
                alt: typeof img.caption === 'string' && img.caption.trim()
                  ? img.caption.trim()
                  : undefined,
              }))}
            initialIndex={fullscreenIndex}
            onClose={onCloseFullscreen ?? noop}
            safetyAuthorId={safetyAuthorId}
            authorName={authorName}
          />
        </Suspense>
      ) : null}
    </>
  );
}
