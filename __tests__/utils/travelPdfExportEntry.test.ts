import { createInitialTravelPdfExportState } from '@/components/travel/travelPdfExportEntry';
import { ExportStage } from '@/types/pdf-export';
import { i18n, translate } from '@/i18n';

afterEach(async () => { await i18n.changeLanguage('ru'); });

it('creates independent default settings for separate export entry mounts', () => {
  const first = createInitialTravelPdfExportState();
  const second = createInitialTravelPdfExportState();
  expect(first).toEqual(second);
  expect(first).not.toBe(second);
  expect(first.lastSettings).not.toBe(second.lastSettings);
  expect(first.lastSettings.checklistSections).not.toBe(second.lastSettings.checklistSections);
  expect(first).toMatchObject({
    isGenerating: false, progress: 0, currentStage: ExportStage.ERROR,
    lastSettings: {
      subtitle: '', coverType: 'auto', template: 'minimal', sortOrder: 'date-desc',
      includeToc: true, includeGallery: true, includeMap: true, includeChecklists: false,
      checklistSections: ['clothing', 'food', 'electronics'],
    },
  });
});

it('reads the current locale at access time even when mount predates a locale change', async () => {
  await i18n.changeLanguage('ru');
  const state = createInitialTravelPdfExportState();
  const originalTitle = state.lastSettings.title;
  await i18n.changeLanguage('en');
  expect(state.lastSettings.title).toBe(translate('travel:components.travel.pdfExport.defaultBookTitle'));
  expect(state.lastSettings.title).not.toBe(originalTitle);
});
