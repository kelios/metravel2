import { act, renderHook } from '@testing-library/react-native';
import { Animated } from 'react-native';
import {
  HOME_HERO_SLIDER_AUTOPLAY_MS,
  useHomeHeroSlider,
} from '@/components/home/useHomeHeroSlider';

jest.mock('react-native/Libraries/Utilities/Platform', () => ({
  __esModule: true,
  default: {
    OS: 'web',
    select: (options: Record<string, unknown>) => options.web ?? options.default,
  },
}));
jest.mock('@/components/ui/ImageCardMedia', () => ({ isIOSSafariUserAgent: () => false }));

const slides = [{ title: 'First' }, { title: 'Second' }, { title: 'Third' }];
const getSlideSource = () => null;

const renderSlider = (prefersReducedMotion = false) => renderHook(
  (props: { prefersReducedMotion: boolean }) => useHomeHeroSlider({
    slides,
    showSideSlider: true,
    sliderMediaWidth: 480,
    sliderHeight: 320,
    prefersReducedMotion: props.prefersReducedMotion,
    getSlideSource,
  }),
  { initialProps: { prefersReducedMotion } },
);

describe('useHomeHeroSlider autoplay pause', () => {
  let loop: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    loop = jest.spyOn(Animated, 'loop').mockReturnValue({
      start: jest.fn(),
      stop: jest.fn(),
      reset: jest.fn(),
    });
  });

  afterEach(() => {
    loop.mockRestore();
    jest.useRealTimers();
  });

  const advance = (ms: number) => act(() => {
    jest.advanceTimersByTime(ms);
  });

  it('stops the timer from the pause control and still moves on next and previous', async () => {
    const { result, unmount } = await renderSlider();
    try {
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS);
      expect(result.current.currentSlide).toBe(slides[1]);
      expect(result.current.autoplayPaused).toBe(false);

      await act(() => {
        result.current.toggleAutoplay();
      });
      expect(result.current.autoplayPaused).toBe(true);
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS * 3);
      expect(result.current.currentSlide).toBe(slides[1]);

      await act(() => {
        result.current.handleNextSlide();
      });
      expect(result.current.currentSlide).toBe(slides[2]);
      await act(() => {
        result.current.handlePrevSlide();
      });
      expect(result.current.currentSlide).toBe(slides[1]);
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS);
      expect(result.current.currentSlide).toBe(slides[1]);

      await act(() => {
        result.current.toggleAutoplay();
      });
      expect(result.current.autoplayPaused).toBe(false);
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS);
      expect(result.current.currentSlide).toBe(slides[2]);
    } finally {
      await unmount();
    }
  });

  it('pauses while hovered and resumes after the pointer leaves', async () => {
    const { result, unmount } = await renderSlider();
    try {
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS);
      expect(result.current.currentSlide).toBe(slides[1]);

      await act(() => {
        result.current.setAutoplayHovered(true);
      });
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS * 2);
      expect(result.current.currentSlide).toBe(slides[1]);

      await act(() => {
        result.current.handleNextSlide();
      });
      expect(result.current.currentSlide).toBe(slides[2]);

      await act(() => {
        result.current.setAutoplayHovered(false);
      });
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS);
      expect(result.current.currentSlide).toBe(slides[0]);
    } finally {
      await unmount();
    }
  });

  it('pauses while the slider has keyboard focus', async () => {
    const { result, unmount } = await renderSlider();
    try {
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS);
      expect(result.current.currentSlide).toBe(slides[1]);

      await act(() => {
        result.current.setAutoplayFocused(true);
      });
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS * 2);
      expect(result.current.currentSlide).toBe(slides[1]);

      await act(() => {
        result.current.handlePrevSlide();
      });
      expect(result.current.currentSlide).toBe(slides[0]);
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS);
      expect(result.current.currentSlide).toBe(slides[0]);

      await act(() => {
        result.current.setAutoplayFocused(false);
      });
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS);
      expect(result.current.currentSlide).toBe(slides[1]);
    } finally {
      await unmount();
    }
  });

  it('does not auto-advance when reduced motion is requested', async () => {
    const { result, rerender, unmount } = await renderSlider(true);
    try {
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS * 2);
      expect(result.current.currentSlide).toBe(slides[0]);
      expect(loop).not.toHaveBeenCalled();

      await act(() => {
        result.current.handleNextSlide();
      });
      expect(result.current.currentSlide).toBe(slides[1]);
      await act(() => {
        result.current.handlePrevSlide();
      });
      expect(result.current.currentSlide).toBe(slides[0]);

      await rerender({ prefersReducedMotion: false });
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS);
      expect(result.current.currentSlide).toBe(slides[1]);
      await rerender({ prefersReducedMotion: true });
      await advance(HOME_HERO_SLIDER_AUTOPLAY_MS * 2);
      expect(result.current.currentSlide).toBe(slides[1]);
    } finally {
      await unmount();
    }
  });
});
