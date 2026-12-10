import { act, renderHook } from '@testing-library/react-native';
import { Image as RNImage } from 'react-native';
import { useHomeHeroSlider } from '@/components/home/useHomeHeroSlider';

jest.mock('react-native/Libraries/Utilities/Platform', () => ({
  __esModule: true, default: { OS: 'web', select: (options: Record<string, unknown>) => options.web ?? options.default },
}));
jest.mock('@/components/ui/ImageCardMedia', () => ({ isIOSSafariUserAgent: () => false }));

// Предзагрузка следующего кадра книги: кадр помечается загруженным только после
// успешного `Image.prefetch`; ошибка или ожидание дольше 1 с — не помечают.
const slides = [{ uri: 'https://cdn.example.com/a.jpg' }, { uri: 'https://cdn.example.com/b.jpg' }];
const getSlideSource = (slide: { uri: string }) => slide;

const renderSlider = () => renderHook(() => useHomeHeroSlider({
  slides, showSideSlider: false, sliderMediaWidth: 480, sliderHeight: 320,
  prefersReducedMotion: true, getSlideSource,
}));

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('useHomeHeroSlider slide prefetch (web)', () => {
  // jest-мок RN Image не несёт статического `prefetch`; на web его даёт RN-Web.
  const images = RNImage as unknown as { prefetch?: jest.Mock };
  const original = images.prefetch;
  let prefetch: jest.Mock;
  const stubPrefetch = (impl: () => Promise<boolean>) => { prefetch = jest.fn(impl); images.prefetch = prefetch; };
  afterEach(() => { images.prefetch = original; jest.useRealTimers(); });

  it('marks the next slide loaded after a successful prefetch', async () => {
    stubPrefetch(() => Promise.resolve(true));
    const { result } = await renderSlider();
    await flush();
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(result.current.loadedSlides.has(1)).toBe(true);
  });

  it('does not mark the slide loaded when prefetch fails', async () => {
    stubPrefetch(() => Promise.reject(new Error('404')));
    const { result } = await renderSlider();
    await flush();
    expect(result.current.loadedSlides.has(1)).toBe(false);
  });

  it('gives up after 1s and ignores a late prefetch result', async () => {
    jest.useFakeTimers();
    let finish: (value: boolean) => void = () => {};
    stubPrefetch(() => new Promise<boolean>((resolve) => { finish = resolve; }));
    const { result } = await renderSlider();
    await act(async () => { jest.advanceTimersByTime(999); });
    expect(result.current.loadedSlides.has(1)).toBe(false);
    await act(async () => { jest.advanceTimersByTime(1); });
    await flush();
    finish(true);
    await flush();
    expect(result.current.loadedSlides.has(1)).toBe(false);
  });
});
