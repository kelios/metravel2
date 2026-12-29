// src/types/pdf-gallery.ts
// Типы для галерей в PDF экспорте

/**
 * Типы раскладок галерей
 */
export type GalleryLayout = 
  | 'grid'        // Сетка с одинаковыми размерами
  | 'masonry'     // Мозаика Pinterest-style
  | 'collage'     // Коллаж с предопределенными шаблонами
  | 'polaroid'    // Полароид с рамками
  | 'slideshow';  // Одно фото на страницу

/**
 * Позиция подписи к фото
 */
export type CaptionPosition = 'bottom' | 'top' | 'overlay' | 'none';

/**
 * Подпись к фотографии
 */
export interface PhotoCaption {
  text?: string;
  location?: string;
  date?: string;
  showMetadata: boolean;
  position: CaptionPosition;
}

/**
 * Настройки галереи
 */
export interface GallerySettings {
  layout: GalleryLayout;
  columns?: number; // Для grid: 2, 3, 4
  showCaptions: boolean;
  captionPosition: CaptionPosition;
  spacing: 'compact' | 'normal' | 'spacious';
  borderStyle?: 'none' | 'thin' | 'thick' | 'polaroid';
  backgroundColor?: string;
}

/**
 * Фотография с метаданными
 */
export interface GalleryPhoto {
  id: string | number;
  url: string;
  thumbnailUrl?: string;
  caption?: PhotoCaption;
  width?: number;
  height?: number;
  aspectRatio?: number;
  exif?: {
    camera?: string;
    lens?: string;
    focalLength?: string;
    aperture?: string;
    iso?: string;
    shutterSpeed?: string;
    date?: string;
    location?: {
      lat: number;
      lng: number;
      name?: string;
    };
  };
}

/**
 * Шаблоны коллажей
 */
export type CollageTemplate = 
  | 'hero-left'      // Одно большое слева + 4 маленьких справа
  | 'hero-right'     // Одно большое справа + 4 маленьких слева
  | 'hero-top'       // Одно большое сверху + 3 маленьких снизу
  | 'hero-bottom'    // Одно большое снизу + 3 маленьких сверху
  | 'symmetric'      // Симметричная раскладка
  | 'asymmetric'     // Асимметричная раскладка
  | 'magazine';      // Журнальная раскладка

/**
 * Вычислить оптимальное количество колонок для количества фото
 */
export function calculateOptimalColumns(photoCount: number, layout: GalleryLayout): number {
  if (layout === 'slideshow') return 1;
  if (layout === 'collage') return 1; // Коллаж - это один блок
  
  if (photoCount <= 2) return 2;
  if (photoCount <= 4) return 2;
  if (photoCount <= 9) return 3;
  return 4;
}

/**
 * Выбрать оптимальную раскладку на основе количества фото
 */
export function suggestGalleryLayout(photoCount: number): GalleryLayout {
  if (photoCount === 1) return 'slideshow';
  if (photoCount <= 3) return 'grid';
  if (photoCount <= 6) return 'collage';
  if (photoCount <= 12) return 'masonry';
  return 'grid';
}
