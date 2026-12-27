import type { TravelMediaImage } from '@/types/types';

export interface SliderImage {
  url: string;
  id: number | string;
  caption?: string;
  updated_at?: string;
  width?: number;
  height?: number;
  media?: TravelMediaImage | null;
}

export interface SliderProps {
  images: SliderImage[];
  showArrows?: boolean;
  showDots?: boolean;
  controlsVisible?: boolean;
  /** Disable when a fixed-height host renders the caption below its media frame. */
  showCaption?: boolean;
  hideArrowsOnMobile?: boolean;
  aspectRatio?: number;
  /** Fallback media aspect ratio when API gallery items omit width/height. */
  contentAspectRatio?: number;
  fit?: 'cover' | 'contain';
  fullBleed?: boolean;
  autoPlay?: boolean;
  autoPlayInterval?: number;
  onIndexChanged?: (index: number) => void;
  imageProps?: any;
  preloadCount?: number;
  blurBackground?: boolean;
  onFirstImageLoad?: () => void;
  mobileHeightPercent?: number;
  onImagePress?: (index: number) => void;
  /** Desktop article photo action. Other carousels retain group semantics. */
  desktopPhotoLabel?: string;
  /** Web: called before a pointer, touch, keyboard, or arrow interaction starts. */
  onInteractionStart?: () => void;
  /** When true, the first slide is treated as already loaded (for cached hero handoff). */
  firstImagePreloaded?: boolean;
  /** Web: the exact loaded URL selected by the browser for the cover. */
  firstImageSrc?: string;
  /** When true, slider fills parent container height instead of computing from aspect ratio */
  fillContainer?: boolean;
  /** When true, skip rendering the first slide image (LCP Hero overlay covers it). */
  skipFirstSlideImage?: boolean;
}

export interface SliderRef {
  scrollTo: (index: number, animated?: boolean) => void;
  next: () => void;
  prev: () => void;
}

export type LoadStatus = 'loading' | 'loaded' | 'error';
