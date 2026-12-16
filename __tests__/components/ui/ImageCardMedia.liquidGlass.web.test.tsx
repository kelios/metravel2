/**
 * @jest-environment jsdom
 *
 * «Жидкое стекло» вокруг `contain`-фото (решение владельца 16.12.2026).
 *
 * Инварианты:
 *  - цвета берутся с краёв уже загруженного кадра, без второго растра (#1208);
 *    канва недоступна или края прозрачные — рецепта нет, остаётся одноцветное стекло;
 *  - кадр с полями «парит» через transform + clip-path: бокс `<img>` не меняется,
 *    значит сдвига вёрстки (CLS) нет; кадр без полей не трогаем;
 *  - включается только у фото-слотов (`liquidGlass`), значки и зум не задеты.
 */
const { act, createElement } = require('react');
const { createRoot } = require('react-dom/client');
const renderer = require('test-renderer');
const { Platform, StyleSheet } = require('react-native');

const mockWebImageProps = jest.fn();
jest.mock('@/components/ui/ImageCardMediaWebHelpers', () => {
  const actual = jest.requireActual('@/components/ui/ImageCardMediaWebHelpers');
  const React = require('react');
  return { ...actual, WebMainImage: (props: Record<string, unknown>) => {
    mockWebImageProps(props);
    return React.createElement(actual.WebMainImage, props);
  } };
});

// Стили стекла выбираются `Platform.select` при загрузке модуля — грузим его как web.
const loadPlatform = Platform.OS;
Platform.OS = 'web';
const { WebMainImage } = jest.requireActual('@/components/ui/ImageCardMediaWebHelpers');
const { default: ImageCardMedia } = require('@/components/ui/ImageCardMedia');
const {
  liquidGlassBackground,
  sampleLetterboxEdges,
} = require('@/utils/letterboxLiquidGlass');
Platform.OS = loadPlatform;

const originalGetContext = (global as any).HTMLCanvasElement.prototype.getContext;
const stubCanvas = (data: number[] | Error) => {
  (global as any).HTMLCanvasElement.prototype.getContext = () => ({
    drawImage: () => undefined,
    getImageData: () => {
      if (data instanceof Error) throw data;
      return { data: Uint8ClampedArray.from(data) };
    },
  });
};
afterEach(() => {
  (global as any).HTMLCanvasElement.prototype.getContext = originalGetContext;
});

/** Сетка 4×16: левый столбец — `left`, правый — `right`, середина — серая. */
const grid = (left: number[], right: number[], alpha = 255) => {
  const data: number[] = [];
  for (let row = 0; row < 16; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const c = col === 0 ? left : col === 3 ? right : [128, 128, 128];
      data.push(c[0], c[1], c[2], alpha);
    }
  }
  return data;
};

describe('рецепт жидкого стекла', () => {
  const img = () => document.createElement('img') as HTMLImageElement;

  it('берёт шесть цветов с левого и правого края кадра', () => {
    stubCanvas(grid([200, 40, 40], [40, 40, 200]));
    const edges = sampleLetterboxEdges(img());
    expect(edges).toEqual([
      [200, 40, 40], [40, 40, 200],
      [200, 40, 40], [40, 40, 200],
      [200, 40, 40], [40, 40, 200],
    ]);
  });

  it('прозрачные края (значок, логотип) рецепта не дают', () => {
    stubCanvas(grid([200, 40, 40], [40, 40, 200], 0));
    expect(sampleLetterboxEdges(img())).toBeNull();
  });

  it('грязная по CORS канва рецепта не даёт', () => {
    stubCanvas(new DOMException('Tainted canvas', 'SecurityError'));
    expect(sampleLetterboxEdges(img())).toBeNull();
  });

  it('слои: зерно сверху, затем блик, шесть пятен и подложка; без единого запроса', () => {
    const background = liquidGlassBackground(Array.from({ length: 6 }, () => [90, 120, 60]));
    expect(background.startsWith('url("data:image/svg+xml,')).toBe(true);
    expect(background).toContain('linear-gradient(115deg');
    expect(background.match(/radial-gradient\(/g)).toHaveLength(6);
    expect(background).not.toMatch(/url\("?https?:/);
  });

  it('под пятнами лежит сплошная подложка от левого края к правому — без молочных провалов', () => {
    const background = liquidGlassBackground([
      [200, 40, 40],
      [40, 40, 200],
      [200, 40, 40],
      [40, 40, 200],
      [200, 40, 40],
      [40, 40, 200],
    ]);
    const base = background.slice(background.lastIndexOf('linear-gradient(90deg'));
    expect(base).toMatch(/^linear-gradient\(90deg,rgb\(\d+ \d+ \d+ \/ 1\),rgb\(\d+ \d+ \d+ \/ 1\)\)$/);
    const [left, right] = [...base.matchAll(/rgb\((\d+) (\d+) (\d+)/g)].map((m) => m.slice(1).map(Number));
    expect(left[0]).toBeGreaterThan(left[2]);
    expect(right[2]).toBeGreaterThan(right[0]);
  });
});

describe('WebMainImage: кадр «парит» без сдвига вёрстки', () => {
  const SRC = 'https://metravel.by/gallery/645/gallery/portrait.webp';

  const mountAndLoad = (
    props: Record<string, unknown>,
    natural: { width: number; height: number },
    box = { width: 1600, height: 900 },
  ) => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(createElement(WebMainImage, {
      src: SRC, alt: '', width: 400, height: 300, fit: 'contain', borderRadius: 12,
      loading: 'eager', priority: 'high', loaded: false, ...props,
    })));
    const image = host.querySelector('img') as HTMLImageElement;
    Object.defineProperties(image, {
      complete: { configurable: true, value: true },
      naturalWidth: { configurable: true, value: natural.width },
      naturalHeight: { configurable: true, value: natural.height },
      currentSrc: { configurable: true, value: SRC },
      clientWidth: { configurable: true, value: box.width },
      clientHeight: { configurable: true, value: box.height },
    });
    act(() => { image.dispatchEvent(new Event('load')); });
    const resize = (next: { width: number; height: number }) => Object.defineProperties(image, {
      clientWidth: { configurable: true, value: next.width },
      clientHeight: { configurable: true, value: next.height },
    });
    return { image, resize, close: () => { act(() => root.unmount()); host.remove(); } };
  };

  // jsdom без ResizeObserver — ловим колбэк, чтобы сыграть ресайз слота.
  const observers: Array<() => void> = [];
  const originalResizeObserver = (global as any).ResizeObserver;
  beforeEach(() => {
    observers.length = 0;
    (global as any).ResizeObserver = class {
      constructor(cb: () => void) { observers.push(cb); }
      observe() {}
      disconnect() {}
    };
  });
  afterEach(() => { (global as any).ResizeObserver = originalResizeObserver; });

  it('портрет в широком слоте: уменьшение transform и скругление ровно по картинке', () => {
    const { image, close } = mountAndLoad({ floatLetterbox: true }, { width: 1200, height: 1600 });
    expect(image.style.transform).toBe('scale(0.9)');
    // 0.75 / (16/9) = 0.422 ширины слота → по 28.9% пустых полей слева и справа.
    expect(image.style.clipPath).toBe('inset(0% 28.9% round 11.111px)');
    expect(image.dataset.letterboxFloat).toBe('0.422,1');
    // Бокс прежний — сдвига вёрстки нет.
    expect(image.style.width).toBe('100%');
    expect(image.style.height).toBe('100%');
    expect(image.style.opacity).toBe('1');
    close();
  });

  it('панорама в квадратном слоте: поля сверху и снизу', () => {
    const onLetterboxFloat = jest.fn();
    const { image, close } = mountAndLoad(
      { floatLetterbox: true, onLetterboxFloat },
      { width: 3000, height: 1000 },
      { width: 900, height: 900 },
    );
    expect(image.style.clipPath).toBe('inset(33.35% 0% round 11.111px)');
    expect(onLetterboxFloat).toHaveBeenLastCalledWith(image, { w: 1, h: 0.333 });
    close();
  });

  it('слот сменил пропорции (поворот, ресайз) — рамка пересчитана, фото не обрезано', () => {
    const onLetterboxFloat = jest.fn();
    const { image, resize, close } = mountAndLoad(
      { floatLetterbox: true, onLetterboxFloat },
      { width: 1200, height: 1600 },
    );
    expect(image.style.clipPath).toBe('inset(0% 28.9% round 11.111px)');

    // Ресайз без новой загрузки: квадратный слот, портрет 3:4 занимает 0.75 ширины.
    resize({ width: 900, height: 900 });
    act(() => { observers.at(-1)?.(); });
    expect(image.style.clipPath).toBe('inset(0% 12.5% round 11.111px)');
    expect(onLetterboxFloat).toHaveBeenLastCalledWith(image, { w: 0.75, h: 1 });

    // Повторная загрузка (новый кандидат srcset) в слоте пропорций кадра — полей нет.
    resize({ width: 600, height: 800 });
    act(() => { image.dispatchEvent(new Event('load')); });
    expect(image.style.clipPath).toBe('');
    expect(image.style.transform).toBe('');
    expect(onLetterboxFloat).toHaveBeenLastCalledWith(image, null);
    close();
  });

  it('кадр без полей не трогает', () => {
    const { image, close } = mountAndLoad({ floatLetterbox: true }, { width: 1600, height: 900 });
    expect(image.style.transform).toBe('');
    expect(image.dataset.letterboxFloat).toBeUndefined();
    close();
  });

  it('без floatLetterbox (значок, зум) не трогает и кадр с полями', () => {
    const { image, close } = mountAndLoad({}, { width: 1200, height: 1600 });
    expect(image.style.transform).toBe('');
    expect(image.style.clipPath).toBe('');
    close();
  });
});

describe('ImageCardMedia: подключение жидкого стекла', () => {
  const originalPlatform = Platform.OS;
  const originalJestWorkerId = process.env.JEST_WORKER_ID;
  const SRC = 'https://metravel.by/gallery/645/gallery/portrait.webp';
  const roots: any[] = [];

  beforeEach(() => {
    mockWebImageProps.mockClear();
    Platform.OS = 'web';
    // Под Jest компонент рисует OptimizedImage; web-ветку открываем как соседние тесты.
    delete process.env.JEST_WORKER_ID;
    stubCanvas(grid([200, 40, 40], [40, 40, 200]));
  });

  afterEach(async () => {
    for (const root of roots) await act(() => root.unmount());
    roots.length = 0;
    Platform.OS = originalPlatform;
    if (originalJestWorkerId) process.env.JEST_WORKER_ID = originalJestWorkerId;
  });

  const renderMedia = async (props: Record<string, unknown> = {}) => {
    const tree = renderer.createRoot();
    roots.push(tree);
    await act(() => {
      tree.render(<ImageCardMedia testID="card-media" src={SRC} width={640} height={360} fit="contain" placeholderColor="#5c6252" {...props} />);
    });
    return tree;
  };

  const styled = (tree: any, match: (style: Record<string, any>) => boolean) =>
    tree.container.queryAll((node: any) => {
      if (typeof node?.type !== 'string' && node?.type?.displayName !== 'View') return false;
      const style = StyleSheet.flatten(node?.props?.style) as Record<string, any> | undefined;
      return Boolean(style && match(style));
    });

  const decodedImg = () => {
    const img = document.createElement('img');
    Object.defineProperty(img, 'currentSrc', { value: SRC, configurable: true });
    return img as HTMLImageElement;
  };
  const reportFloat = async (rect: { w: number; h: number } | null) => {
    await act(async () => {
      mockWebImageProps.mock.calls.at(-1)?.[0].onLetterboxFloat(decodedImg(), rect);
    });
  };
  const shadowsOf = (tree: any) => styled(tree, (s) => String(s.boxShadow ?? '').includes('0 14px 36px'));
  const glassOf = (tree: any) => styled(tree, (s) => String(s.backgroundImage ?? '').includes('feTurbulence'));

  it('фото-слот просит WebMainImage поднять кадр; обычный слот — нет', async () => {
    await renderMedia({ liquidGlass: true });
    expect(mockWebImageProps.mock.calls.at(-1)?.[0].floatLetterbox).toBe(true);
    mockWebImageProps.mockClear();
    await renderMedia();
    expect(mockWebImageProps.mock.calls.at(-1)?.[0].floatLetterbox).toBe(false);
  });

  it('кадр поднят — тень ровно под ним и слои стекла из цветов краёв', async () => {
    const tree = await renderMedia({ liquidGlass: true });
    await reportFloat({ w: 0.4, h: 1 });

    const shadows = shadowsOf(tree);
    expect(shadows).toHaveLength(1);
    // 0.4 слота × scale 0.9 = 36% ширины, по центру: 32% слева.
    const shadow = StyleSheet.flatten(shadows[0].props.style);
    expect(shadow.width).toBe('36%');
    expect(shadow.left).toBe('32%');
    expect(shadow.height).toBe('90%');
    expect(shadow.top).toBe('5%');

    const glass = glassOf(tree);
    expect(glass).toHaveLength(1);
    expect(String(StyleSheet.flatten(glass[0].props.style).boxShadow)).toContain('inset 0 1px 0');
  });

  it('новая доля слота после ресайза двигает тень; полей не стало — тень и стекло уходят', async () => {
    const tree = await renderMedia({ liquidGlass: true });
    await reportFloat({ w: 0.4, h: 1 });
    await reportFloat({ w: 0.75, h: 1 });
    expect(StyleSheet.flatten(shadowsOf(tree)[0].props.style).width).toBe('67.5%');

    await reportFloat(null);
    expect(shadowsOf(tree)).toHaveLength(0);
    expect(glassOf(tree)).toHaveLength(0);
  });

  it('другой кадр в той же ячейке не наследует тень и стекло прежнего', async () => {
    const tree = await renderMedia({ liquidGlass: true });
    await reportFloat({ w: 0.4, h: 1 });
    expect(shadowsOf(tree)).toHaveLength(1);

    await act(() => {
      tree.render(<ImageCardMedia testID="card-media" src="https://metravel.by/gallery/645/gallery/other.webp" width={640} height={360} fit="contain" placeholderColor="#5c6252" liquidGlass />);
    });
    expect(shadowsOf(tree)).toHaveLength(0);
    expect(glassOf(tree)).toHaveLength(0);
  });

  it('кадр без полей стекла и тени не получает', async () => {
    const tree = await renderMedia({ liquidGlass: true });
    await reportFloat(null);
    expect(glassOf(tree)).toHaveLength(0);
    expect(shadowsOf(tree)).toHaveLength(0);
  });
});
