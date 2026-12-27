import type { Travel } from '@/types/types';
import type { SupportedLocale } from '@/i18n/config';
import { View } from 'react-native';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Feather from '@expo/vector-icons/Feather';
import { useTranslation } from '@/i18n/LocaleProvider';
import { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import type { SliderRef } from '@/components/travel/sliderParts/types';
import PhotoLinkButton from './PhotoLinkButton.web';
import { publicPhotoArticlePath, publicGalleryPhotoLink, resolveGalleryPhotoFragment, fullscreenArticlePhotoFrames } from './travelPhotoLink';

// The slider is already deferred by TravelHeroSlots.web. Keep the index in
// that same post-hero graph; gridOpen still exclusively controls its mount.
import PhotoIndexGrid from './PhotoIndexGrid.web';

import FullscreenGallery from '@/components/travel/FullscreenGallery';
import Slider from '@/components/travel/Slider.web';

type GalleryImage = Record<string, any>;

const noop = () => {};

// Счётчик кадра стоит слева (left 12 + плашка). Ряд кнопок не заходит в эту полосу,
// иначе на 320 «Все фото» накрывает «1/9» (#5410).
const GALLERY_COUNTER_LANE_PX = 96;

const ABSOLUTE_FILL_STYLE = {
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
} as any;

export default function TravelHeroInteractiveSlider({
  galleryImages,
  photoArticle,
  isMobile,
  aspectRatio,
  preloadCount,
  controlsVisible = true,
  firstImagePreloaded,
  firstImageSrc,
  onFirstImageLoad,
  onImagePress,
  onIndexChanged,
  onInteractionStart,
  visible = true,
  skipFirstSlideImage = false,
  fullscreenVisible = false,
  fullscreenIndex = 0,
  onCloseFullscreen,
  safetyAuthorId,
  authorName,
  authoredLocale,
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
  skipFirstSlideImage?: boolean;
  fullscreenVisible?: boolean;
  fullscreenIndex?: number;
  onCloseFullscreen?: () => void;
  /** Автор травела — автор его фото для жалобы в fullscreen (#2133). */
  safetyAuthorId?: number | string | null;
  authorName?: string | null;
  authoredLocale?: SupportedLocale;
}) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const slider = useRef<SliderRef>(null);
  const [currentIndex,setCurrentIndex] = useState(0);
  const [gridOpen,setGridOpen] = useState(false);
  const [activePath,setActivePath] = useState<string|null>(null);
  const handled = useRef<string|null>(null);
  const manualFragment = useRef<string|null>(null);
  const path = photoArticle ? publicPhotoArticlePath(photoArticle) : null;
  const onSlideChanged = useCallback((index:number)=>{
    setCurrentIndex(index);
    onIndexChanged?.(index);
  },[onIndexChanged]);
  const manualInteraction=useCallback(()=>{
    manualFragment.current=window.location.pathname+window.location.hash;
    onInteractionStart?.();
  },[onInteractionStart]);
  const selectFrame = useCallback((index:number, manual=false)=>{
    if(!slider.current || index<0 || index>=galleryImages.length)return;
    if(manual)manualInteraction();else onInteractionStart?.();
    slider.current.scrollTo(index,false);
  },[galleryImages.length,manualInteraction,onInteractionStart]);
  useEffect(()=>{
    if(!visible)return;
    let frame=0;
    const applyFragment=()=>{
      cancelAnimationFrame(frame);
      const pathname=window.location.pathname;
      const hash=window.location.hash;
      setActivePath(path && pathname===path ? path : null);
      const index=resolveGalleryPhotoFragment(path,pathname,hash,galleryImages);
      if(index===null || !galleryImages.length){handled.current=null;manualFragment.current=null;return;}
      if(manualFragment.current===pathname+hash)return;
      const key=JSON.stringify([pathname,hash,index,galleryImages[index]?.photoId]);
      if(handled.current===key)return;
      // Child slider has committed its imperative handle and layout before selection.
      frame=requestAnimationFrame(()=>{
        if(window.location.pathname!==pathname || window.location.hash!==hash || !slider.current || manualFragment.current===pathname+hash)return;
        handled.current=key;
        selectFrame(index);
      });
    };
    const handleLocationChange=()=>{manualFragment.current=null;applyFragment()};
    applyFragment();
    window.addEventListener('hashchange',handleLocationChange);
    window.addEventListener('popstate',handleLocationChange);
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener('hashchange',handleLocationChange);
      window.removeEventListener('popstate',handleLocationChange);
    };
  },[path,galleryImages,visible,selectFrame]);
  const sharePath=activePath===path?activePath:null;
  const link=publicGalleryPhotoLink(sharePath,galleryImages,currentIndex);
  const fullscreenRows=fullscreenArticlePhotoFrames(sharePath,galleryImages);
  if (!visible) return null;

  return (
    <>
    <View style={ABSOLUTE_FILL_STYLE} collapsable={false}>
      <Slider
        ref={slider}
        images={galleryImages as any}
        showArrows
        controlsVisible={controlsVisible}
        // Паритет с устройством: на mobile навигация — свайп + точки, стрелки только desktop.
        hideArrowsOnMobile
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
        firstImageSrc={firstImageSrc}
        desktopPhotoLabel={isMobile ? undefined : t('travel:components.travel.FullscreenGallery.prosmotr_fotografiy_vo_ves_ekran_63f790d9')}
        onImagePress={onImagePress}
        onIndexChanged={onSlideChanged}
        showCaption={false}
        onInteractionStart={manualInteraction}
        skipFirstSlideImage={skipFirstSlideImage}
      />
      {controlsVisible && (galleryImages.length>1 || link) && <div
        data-testid="gallery-overlay-actions"
        style={{position:'absolute',top:12,right:12,zIndex:DESIGN_TOKENS.zIndex.fixed,display:'flex',gap:6,alignItems:'center',justifyContent:'flex-end',
          ...(isMobile ? {maxWidth:`calc(100% - ${GALLERY_COUNTER_LANE_PX}px)`,flexWrap:'wrap'} : null)}}>
        {galleryImages.length>1 && <button type="button" aria-label={t('travel:photoGallery.openIndex')}
          onClick={()=>setGridOpen(true)}
          style={{display:'inline-flex',alignItems:'center',justifyContent:'center',gap:6,minHeight:44,minWidth:44,
            padding:isMobile ? 0 : '0 10px',background:colors.overlay,color:colors.textOnDark,border:0,borderRadius:DESIGN_TOKENS.radii.md,
            fontSize:14,fontWeight:600,cursor:'pointer'}}>
          <Feather name="grid" size={16} color={colors.textOnDark} aria-hidden />
          {isMobile ? null : t('travel:photoGallery.allPhotos')}
        </button>}
        {link && <PhotoLinkButton key={link} href={link} compact={isMobile}/>}
      </div>}
    </View>
    {gridOpen && <Suspense fallback={null}><PhotoIndexGrid images={galleryImages} currentIndex={currentIndex}
      onClose={()=>setGridOpen(false)} onSelect={index=>{
        selectFrame(index,true);
        setGridOpen(false);
        if (!isMobile) onImagePress(index);
      }}/></Suspense>}
    <FullscreenGallery
      visible={fullscreenVisible}
      photoLinks={fullscreenRows.map(row=>row.link)}
      images={fullscreenRows.map(row=>row.image)}
      initialIndex={Math.max(0,fullscreenRows.findIndex(row=>row.sourceIndex===fullscreenIndex))}
      onClose={onCloseFullscreen ?? noop}
      safetyAuthorId={safetyAuthorId}
      authorName={authorName}
      authoredLocale={authoredLocale}
    />
    </>
  );
}
