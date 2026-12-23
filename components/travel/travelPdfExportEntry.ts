import { lazy } from 'react';
import { ExportStage } from '@/types/pdf-export';
import type { ShareButtonsPdfExportState } from '@/components/travel/ShareButtonsPdfExportBridge';
import { translate as i18nT } from '@/i18n';

// Only the lazy factory references the bridge at runtime. Every mount gets
// independent settings; the title getter follows the active locale.
export const ShareButtonsPdfExportBridgeLazy = lazy(() => import('@/components/travel/ShareButtonsPdfExportBridge'));

export const createInitialTravelPdfExportState = (): ShareButtonsPdfExportState => ({
  isGenerating: false,
  progress: 0,
  currentStage: ExportStage.ERROR,
  lastSettings: {
    get title() { return i18nT('travel:components.travel.pdfExport.defaultBookTitle') },
    subtitle: '',
    coverType: 'auto',
    template: 'minimal',
    sortOrder: 'date-desc',
    includeToc: true,
    includeGallery: true,
    includeMap: true,
    includeChecklists: false,
    checklistSections: ['clothing', 'food', 'electronics'],
  },
});
