/**
 * @jest-environment jsdom
 * @jest-environment-options {"url":"https://metravel.by/"}
 */

import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react';

let StableContent: (typeof import('@/components/travel/StableContent.web'))['default'];

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    text: '#111111',
    textMuted: '#666666',
    primary: '#0a84ff',
    focus: '#ff00ff',
    surfaceMuted: '#f7f7f7',
    borderLight: '#e5e7eb',
    backgroundSecondary: '#fafafa',
    mutedBackground: '#f3f4f6',
    boxShadows: {
      card: '0 8px 24px rgba(0, 0, 0, 0.08)',
      light: '0 4px 14px rgba(0, 0, 0, 0.06)',
    },
  }),
}));

jest.mock('@/components/travel/FullscreenGallery', () => ({
  __esModule: true,
  default: require('@/components/travel/FullscreenGallery.web').default,
}));

// Заглушка обязана донести letterboxGlassFill: useWebEffects берёт рецепт «цветного
// стекла» оттуда, чтобы поля в теле статьи и в ImageCardMedia не разъезжались.
// Сам рецепт проверяет ImageCardMedia.dataPlaceholder.web.test.tsx.
jest.mock('@/components/ui/ImageCardMedia', () => ({
  __esModule: true,
  default: ({ src, alt }: { src?: string; alt?: string }) => <img src={src} alt={alt} />,
  letterboxGlassFill: (color: string) => `glass(${color})`,
}));

// «Жидкое стекло» по краям кадра (`utils/letterboxLiquidGlass`) проверяется своим
// тестом; здесь — только порядок: оно первым, одноцветное стекло — запасным.
const mockLiquidGlassFromImage = jest.fn<string | null, [HTMLImageElement]>(() => null);
jest.mock('@/utils/letterboxLiquidGlass', () => ({
  liquidGlassFromImage: (img: HTMLImageElement) => mockLiquidGlassFromImage(img),
}));

/**
 * #1233: поля letterbox под `contain`-фото закрывает доминантный цвет кадра, а не
 * нейтральная заливка темы.
 *
 * Проверяем именно рантайм-ветку: CSS-контракт (`webStyles.letterboxFill.test.ts`)
 * держит переменную в правилах, но первая версия правки доехала до прода мёртвой —
 * заливка пропускала ячейки `.img-jrow`, а под них уходит КАЖДЫЙ абзац-картинка,
 * включая одиночный. Тест на стилях этого не ловил.
 */
describe('rich image letterbox fill runtime (#1233)', () => {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;

  const stubCanvas = (pixel: number[] | Error) => {
    HTMLCanvasElement.prototype.getContext = (() => ({
      drawImage: () => undefined,
      getImageData: () => {
        if (pixel instanceof Error) throw pixel;
        return { data: pixel };
      },
    })) as unknown as typeof originalGetContext;
  };

  const markLoaded = (img: HTMLImageElement, width = 1200, height = 1600) => {
    Object.defineProperty(img, 'complete', { value: true, configurable: true });
    Object.defineProperty(img, 'naturalWidth', { value: width, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: height, configurable: true });
  };

  // Одиночный абзац-картинка — самый частый случай в теле статьи. groupConsecutiveImages
  // всё равно заворачивает его в `.img-jrow`, поэтому это и есть основной путь заливки.
  //
  // `src` у каждого теста свой: цвет кадра кэшируется по URL на уровне модуля, и общий
  // адрес протащил бы результат первого теста в остальные.
  const lonePortrait = (name: string) =>
    `<p>Текст до фото.</p><p><img src="https://metravel.by/media-resize/uploads/${name}.jpg" /></p><p>Текст после.</p>`;

  beforeAll(async () => {
    StableContent = (await import('@/components/travel/StableContent.web')).default;
  });

  beforeEach(() => {
    // Без этого каждый web-эффект выходит на первой строке и обработчик load не вешается.
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    const existing = document.getElementById('travel-rich-text-styles');
    if (existing?.parentNode) existing.parentNode.removeChild(existing);
  });

  const renderAndLoadImage = async (html: string) => {
    const { container } = render(<StableContent html={html} contentWidth={700} />);
    await waitFor(() => {
      expect(container.querySelector('.travel-rich-text img')).toBeTruthy();
    });
    const img = container.querySelector('.travel-rich-text img') as HTMLImageElement;
    markLoaded(img);
    img.dispatchEvent(new Event('load'));
    return { container, img };
  };

  it('paints the frame of a lone body photo, which stands outside the magazine grids', async () => {
    stubCanvas([10, 20, 30, 255]);
    const { img } = await renderAndLoadImage(lonePortrait('row-cell'));

    // Одиночное фото обёртки-сетки не получает — заливка обязана доехать и до него.
    expect(img.closest('.img-row-2, .img-grid, .img-grid-mixed')).toBeNull();
    const frame = img.closest('.rich-image-frame') as HTMLElement;
    expect(frame).toBeTruthy();
    expect(frame.style.getPropertyValue('--travel-rich-image-fill')).toBe('glass(#0a141e)'); // кадр 10,20,30 без приглушения
  });

  it('upgrades the single-colour glass to the liquid glass from the photo edges', async () => {
    stubCanvas([10, 20, 30, 255]);
    mockLiquidGlassFromImage.mockReturnValueOnce('liquid(edges)');
    const { img } = await renderAndLoadImage(lonePortrait('liquid-edges'));

    const frame = img.closest('.rich-image-frame') as HTMLElement;
    // Сначала одноцветное стекло, затем — после import() рецепта — жидкое.
    await waitFor(() => {
      expect(frame.style.getPropertyValue('--travel-rich-image-fill')).toBe('liquid(edges)');
    });
    expect(mockLiquidGlassFromImage).toHaveBeenCalledWith(img);
  });

  // «Кадр парит» и в теле статьи: тот же расчёт, что у слайдера (syncLetterboxFloat),
  // плюс тень отдельным span — clip-path срезал бы собственную тень картинки.
  const loadInBox = async (name: string, fit: string) => {
    const { container } = render(<StableContent html={lonePortrait(name)} contentWidth={700} />);
    await waitFor(() => {
      expect(container.querySelector('.travel-rich-text img')).toBeTruthy();
    });
    const img = container.querySelector('.travel-rich-text img') as HTMLImageElement;
    img.style.objectFit = fit;
    Object.defineProperty(img, 'clientWidth', { value: 600, configurable: true });
    Object.defineProperty(img, 'clientHeight', { value: 400, configurable: true });
    markLoaded(img); // портрет 1200×1600 в слоте 600×400 — по бокам поля
    img.dispatchEvent(new Event('load'));
    return img;
  };

  it('floats a letterboxed body photo over the glass with a shadow plate under it', async () => {
    stubCanvas([10, 20, 30, 255]);
    const img = await loadInBox('float-portrait', 'contain');

    // Раскладку «парение» читает в следующем кадре, не вслед за записью аспекта.
    await waitFor(() => {
      expect(img.style.transform).toBe('scale(0.9)');
    });
    expect(img.style.clipPath).toBe('inset(0% 25% round 11.111px)');
    const shadow = img.parentElement?.querySelector(':scope > .rich-image-float-shadow') as HTMLElement;
    expect(shadow).toBeTruthy();
    expect(shadow.getAttribute('aria-hidden')).toBe('true');
    expect(shadow.nextElementSibling).toBe(img);
    // Видимая картинка: 600×0.5×0.9 = 270 по ширине, 400×0.9 = 360 по высоте, по центру.
    expect([shadow.style.left, shadow.style.top, shadow.style.width, shadow.style.height]).toEqual([
      '165px',
      '20px',
      '270px',
      '360px',
    ]);
  });

  it('opens the gallery from a click on the glass around a floating body photo', async () => {
    stubCanvas([10, 20, 30, 255]);
    const img = await loadInBox('float-click', 'contain');
    await waitFor(() => {
      expect(img.dataset.letterboxFloat).toBeTruthy();
    });

    // clip-path вынул поля из зоны попадания <img> — клик приходит в саму рамку.
    fireEvent.click(img.closest('.rich-image-frame') as HTMLElement);
    // Галерея приходит ленивым чанком — под нагрузкой параллельного прогона дольше 1 с.
    await waitFor(
      () => {
        expect(document.querySelector('[data-testid="travel-fullscreen-gallery"]')).toBeTruthy();
      },
      { timeout: 10000 },
    );
  }, 15000);

  it('does not float a cover-cropped body photo: it has no fields', async () => {
    stubCanvas([10, 20, 30, 255]);
    const img = await loadInBox('cover-cell', 'cover');
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

    expect(img.style.transform).toBe('');
    expect(img.parentElement?.querySelector('.rich-image-float-shadow')).toBeNull();
  });

  it('leaves the frame on the neutral surface when the canvas is tainted', async () => {
    stubCanvas(new DOMException('Tainted canvas', 'SecurityError'));
    const { img } = await renderAndLoadImage(lonePortrait('tainted'));

    const frame = img.closest('.rich-image-frame') as HTMLElement;
    expect(frame.style.getPropertyValue('--travel-rich-image-fill')).toBe('');
  });

  // Полностью прозрачный кадр усредняется в чёрный — это не его цвет, и подставлять
  // чёрные поля под прозрачный PNG нельзя.
  it('does not treat a fully transparent frame as black', async () => {
    stubCanvas([0, 0, 0, 0]);
    const { img } = await renderAndLoadImage(lonePortrait('transparent'));

    const frame = img.closest('.rich-image-frame') as HTMLElement;
    expect(frame.style.getPropertyValue('--travel-rich-image-fill')).toBe('');
  });
});
