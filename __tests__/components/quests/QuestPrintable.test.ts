const mockGenerateCanvasMapSnapshot = jest.fn(async () => '');
const mockGenerateLeafletRouteSnapshot = jest.fn(async () => null);

jest.mock('@/utils/mapImageGenerator', () => ({
  generateCanvasMapSnapshot: mockGenerateCanvasMapSnapshot,
  generateStaticMapUrl: jest.fn(async () => ''),
  generateLeafletRouteSnapshot: mockGenerateLeafletRouteSnapshot,
}));

const mockOpenPendingBookPreviewWindow = jest.fn(() => ({}));
const mockOpenBookPreviewWindow = jest.fn();
const mockDiscardPendingBookPreviewWindow = jest.fn();

// Jest резолвит printHtml в native-адаптер; окно браузера — web-адаптер.
jest.mock('@/utils/printHtml', () => jest.requireActual('@/utils/printHtml.web'));

jest.mock('@/utils/openBookPreviewWindow', () => ({
  // обёртки: адаптер печати импортирует модуль до объявления моков ниже
  openPendingBookPreviewWindow: () => mockOpenPendingBookPreviewWindow(),
  openBookPreviewWindow: (...args: unknown[]) => (mockOpenBookPreviewWindow as (...a: unknown[]) => void)(...args),
  discardPendingBookPreviewWindow: (...args: unknown[]) => mockDiscardPendingBookPreviewWindow(...args),
}));

import { Platform } from 'react-native';
import { generatePrintableQuest } from '@/components/quests/QuestPrintable';
import * as printableMap from '@/components/quests/printable/map';
import { restoreWindowStubs, stubWindowProperty } from '../../helpers/windowStubs';

describe('QuestPrintable', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (Platform as { OS: string }).OS = 'web';
    stubWindowProperty('open', jest.fn());
  });

  afterEach(() => {
    restoreWindowStubs();
  });

  it('distinguishes online verification from free input and ignores stale display values', async () => {
    const base = { title: 'Place', location: '', story: '', task: '', answer: () => false,
      lat: 55, lng: 28, mapsUrl: '', answerDisplay: 'STALE_KEY' }
    await generatePrintableQuest({ title: 'Quest', steps: [
      { ...base, id: 'one', answerInput: { mode: 'checked' } },
      { ...base, id: 'two', answerInput: { mode: 'any_text' } },
    ] })
    const html = mockOpenBookPreviewWindow.mock.calls[0][0]
    expect(html).not.toContain('STALE_KEY')
    expect(html).toContain('проверка онлайн')
    expect(html).toContain('свободный ответ')
  })

  it('creates separate player and leader documents without hiding answers in player HTML', async () => {
    const base = { title: 'Synthetic quest', questUrl: 'https://metravel.by/quests/4/fixture', finaleText: 'SYNTHETIC_END', steps: [
      { id: 'step1', title: 'Step 1', location: 'Address', story: 'Story', task: 'QUESTION_FIXTURE', answer: () => true,
        answerDisplay: 'SYNTHETIC_LEGACY_ANSWER', lat: 53.9, lng: 27.5, mapsUrl: '' },
    ] };
    await generatePrintableQuest({ ...base, format: { audience: 'player' } });
    const player = mockOpenBookPreviewWindow.mock.calls[0][0];
    expect(player).toContain('QUESTION_FIXTURE');
    expect(player).toContain('class="map-route-table"');
    expect(player).toContain('class="answer-lines"');
    expect(player).not.toContain('class="leader-page"');
    expect(player).not.toContain('SYNTHETIC_LEGACY_ANSWER');
    expect(player).not.toContain('SYNTHETIC_END');
    expect(player).toContain('name="printAudience"');
    expect(player).toContain('value="player" selected');
    mockGenerateCanvasMapSnapshot.mockClear();
    await generatePrintableQuest({ ...base, format: { audience: 'host' } });
    const host = mockOpenBookPreviewWindow.mock.calls[1][0];
    expect(host).toContain('SYNTHETIC_LEGACY_ANSWER');
    expect(host).toContain('class="leader-page"');
    expect(host).not.toContain('QUESTION_FIXTURE');
    expect(host).not.toContain('class="map-route-table"');
    expect(mockGenerateCanvasMapSnapshot).not.toHaveBeenCalled();
    await generatePrintableQuest(base);
    const combined = mockOpenBookPreviewWindow.mock.calls[2][0];
    expect(combined).toContain('QUESTION_FIXTURE');
    expect(combined).toContain('SYNTHETIC_LEGACY_ANSWER');
    expect(combined).toContain('SYNTHETIC_END');
  });

  it.each(['all', 'google', 'yandex', 'organic', 'none'] as const)('prints only selected %s step QR codes, keeping map, tasks and addresses', async navigation => {
    const steps = Array.from({ length: 8 }, (_, index) => ({ id: `step${index}`, title: `Title ${index}`, location: `Address ${index}`,
      story: 'Story', task: `QUESTION ${index}`, answer: () => true, lat: 53.9 + index / 100, lng: 27.5, mapsUrl: '' }));
    await generatePrintableQuest({ title: 'Fixture', steps, questUrl: 'https://metravel.by/quests/4/fixture', format: { audience: 'player', navigation } });
    const html = mockOpenBookPreviewWindow.mock.calls[0][0];
    expect((html.match(/data-quest-nav-qr=/g) ?? []).length).toBe(navigation === 'all' ? 24 : navigation === 'none' ? 0 : 8);
    expect(html).toContain('class="map-route-table"');
    expect(html).toContain('class="cover-qr-block"');
    for (const step of steps) { expect(html).toContain(step.task); expect(html).toContain(step.location); }
    if (navigation !== 'all' && navigation !== 'none') expect(html).toContain(`data-quest-nav-qr="${navigation}"`);
  });

  it('creates a measured large-print CSS contract without shrinking QR or writing fields', async () => {
    const props = { title: 'Fixture', questUrl: 'https://metravel.by/quests/4/fixture', steps: [
      { id: 'step1', title: 'Heading', location: 'Address', story: 'Long story '.repeat(200), task: 'QUESTION', hint: 'HINT',
        answer: () => true, lat: 53.9, lng: 27.5, mapsUrl: '' },
    ] };
    await generatePrintableQuest({ ...props, format: { audience: 'player', textSize: 'large', navigation: 'google' } });
    const large = mockOpenBookPreviewWindow.mock.calls[0][0];
    expect(large).toContain('<body class="large-print">');
    expect(large).toContain('font-size: 16pt !important');
    expect(large).toContain('.large-print :is(.map-route-table, .leader-table) th { background: #fff !important; color: #111 !important; border: 1px solid #111; }');
    expect(large).toMatch(/\.large-print \.cover-stamp, \.large-print \.cover-for-label, \.large-print \.cover-qr-label \{\s*font-size: 16pt !important; color: #111 !important/);
    expect(large).toContain('.large-print .cover-for-line { border-bottom: 1px solid #111;');
    expect(large).toContain('break-inside: auto; page-break-inside: auto');
    expect(large).toContain('width="80" height="80"');
    expect(large).toContain('min-height: 28px');
    expect(large).toContain('class="map-route-table"');
    expect(large).toContain('Long story '.repeat(200));
    expect(large).toContain('value="large" selected');
    await generatePrintableQuest(props);
    const standard = mockOpenBookPreviewWindow.mock.calls[1][0];
    expect(standard).not.toContain('class="large-print"');
    expect(standard).not.toContain('font-size: 16pt !important');
    expect(standard).toContain('width="80" height="80"');
  });

  it('#2473: кириллическая вывеска PL-перевода печатается с lang языка оригинала', async () => {
    await generatePrintableQuest({
      title: 'Duchy Barkowszczyzny',
      countryCode: 'BY',
      steps: [
        {
          id: 'step-1',
          title: 'Kawiarnia «Ландыш»',
          location: 'Plac',
          story: 'Szyld «Ландыш» wisi nad wejściem.',
          task: 'Policz litery.',
          answer: () => true,
          answerDisplay: 'Konwalia / Ландыш',
          contentLocale: 'pl',
          lat: 55.1,
          lng: 28.6,
          mapsUrl: 'https://maps.google.com/maps?q=55.1,28.6',
        },
      ],
    });

    const html = mockOpenBookPreviewWindow.mock.calls[0][0];
    expect(html).toContain('<h3 class="step-title">Kawiarnia «<span lang="ru">Ландыш</span>»</h3>');
    expect(html).toContain('<p class="story">Szyld «<span lang="ru">Ландыш</span>» wisi nad wejściem.</p>');
    expect(html).toContain('<td class="leader-answer">Konwalia / <span lang="ru">Ландыш</span></td>');
  });

  it('includes quest cover image in printable cover when coverUrl is provided', async () => {
    await generatePrintableQuest({
      title: 'Ереван: Город на вулкане',
      coverUrl: 'https://img.example.com/cover.jpg',
      questUrl: 'https://metravel.by/quests/4/minsk-cmok',
      steps: [
        {
          id: 'step-1',
          title: 'Шаг 1',
          location: 'Площадь',
          story: 'История',
          task: 'Задание',
          answer: () => true,
          lat: 40.1772,
          lng: 44.5035,
          mapsUrl: 'https://maps.google.com/maps?q=40.1772,44.5035',
        },
      ],
    });

    expect(mockOpenBookPreviewWindow).toHaveBeenCalledTimes(1);

    const html = mockOpenBookPreviewWindow.mock.calls[0][0];
    expect(html).toContain('class="cover has-cover-image"');
    expect(html).toContain('class="cover-image-backdrop"');
    expect(html).toContain('https://img.example.com/cover.jpg');
  });

  // #2198: язык разметки — язык текста квеста, а не интерфейса.
  it.each([
    ['pl', /<html lang="pl/],
    ['en', /<html lang="en/],
    [undefined, /<html lang="ru/],
  ])('ставит <html lang> по языку контента шагов (%s)', async (contentLocale, expected) => {
    await generatePrintableQuest({
      title: 'Quest',
      steps: [
        {
          id: 'step-1',
          title: 'Krok 1',
          location: 'Rynek',
          story: 'Historia',
          task: 'Zadanie',
          answer: () => true,
          contentLocale,
          lat: 50.0614,
          lng: 19.9366,
          mapsUrl: '',
        },
      ],
    });

    const html = mockOpenBookPreviewWindow.mock.calls[0][0];
    expect(html).toMatch(expected);
  });

  it('requests a close printable map snapshot so short quest routes stay readable', async () => {
    await generatePrintableQuest({
      title: 'Урочище Вялое',
      steps: [
        {
          id: 'step-1',
          title: 'Шаг 1',
          location: 'Опушка урочища Вялое, поляна у лесной дороги из Рудни',
          story: 'История',
          task: 'Задание',
          answer: () => true,
          lat: 53.9756,
          lng: 26.6891,
          mapsUrl: 'https://maps.google.com/maps?q=53.9756,26.6891',
        },
        {
          id: 'step-2',
          title: 'Шаг 2',
          location: 'Корпуса заброшенного санатория «Лесное»',
          story: 'История',
          task: 'Задание',
          answer: () => true,
          lat: 53.9768,
          lng: 26.6901,
          mapsUrl: 'https://maps.google.com/maps?q=53.9768,26.6901',
        },
      ],
    });

    expect(mockGenerateCanvasMapSnapshot).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({
        maxZoom: 17,
        fitPaddingFactor: 1.08,
      }),
    );
  });

  it.each(['empty', 'incomplete'] as const)('prints the route SVG immediately when the canvas snapshot is %s', async (failure) => {
    if (failure === 'incomplete') mockGenerateCanvasMapSnapshot.mockRejectedValueOnce(new Error('MAP_TILES_INCOMPLETE'));
    const coords = [[50, 19], [50.01, 19.02], [50.02, 19.01]];
    await generatePrintableQuest({
      title: 'Closed route B',
      closeLoop: true,
      steps: coords.map(([lat, lng], index) => ({
        id: String(index + 1), title: 'Stop ' + (index + 1),
        location: 'Place ' + (index + 1), story: '', task: '',
        answer: () => true, lat, lng, mapsUrl: '',
      })),
    });
    expect(mockGenerateCanvasMapSnapshot).toHaveBeenCalledTimes(1);
    expect(mockGenerateCanvasMapSnapshot).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ requireCompleteTiles: true, routeLine: [...coords, coords[0]] }));
    expect(mockGenerateLeafletRouteSnapshot).not.toHaveBeenCalled();
    const html = mockOpenBookPreviewWindow.mock.calls[0][0];
    expect(html).toContain('class="map-svg"');
    expect(html).not.toContain('class="map-image"');
    expect(html).toContain('Stop 1');
    expect(html).toContain('Stop 3');
  });

  // #2102: попап заблокирован — выходим с 'unavailable' до canvas-карты и тайлов.
  it('returns unavailable before rendering the map when the print window is blocked', async () => {
    mockOpenPendingBookPreviewWindow.mockReturnValueOnce(null as never);

    const result = await generatePrintableQuest({
      title: 'Урочище Вялое',
      steps: [
        {
          id: 'step-1',
          title: 'Шаг 1',
          location: 'Опушка',
          story: 'История',
          task: 'Задание',
          answer: () => true,
          lat: 53.9756,
          lng: 26.6891,
          mapsUrl: 'https://maps.google.com/maps?q=53.9756,26.6891',
        },
      ],
    });

    expect(result).toBe('unavailable');
    expect(mockGenerateCanvasMapSnapshot).not.toHaveBeenCalled();
    expect(mockOpenBookPreviewWindow).not.toHaveBeenCalled();
  });

  // #2125: сборка документа упала после резерва — заглушка не остаётся висеть.
  it('closes the reserved print window when building the document fails', async () => {
    const win = { closed: false };
    mockOpenPendingBookPreviewWindow.mockReturnValueOnce(win as never);
    const spy = jest
      .spyOn(printableMap, 'buildPrintableCanvasMapDataUrl')
      .mockRejectedValueOnce(new Error('canvas failed'));

    await expect(
      generatePrintableQuest({
        title: 'Урочище Вялое',
        steps: [
          {
            id: 'step-1',
            title: 'Шаг 1',
            location: 'Опушка',
            story: 'История',
            task: 'Задание',
            answer: () => true,
            lat: 53.9756,
            lng: 26.6891,
            mapsUrl: 'https://maps.google.com/maps?q=53.9756,26.6891',
          },
        ],
      }),
    ).rejects.toThrow('canvas failed');
    expect(mockDiscardPendingBookPreviewWindow).toHaveBeenCalledWith(win);
    expect(mockOpenBookPreviewWindow).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
