/**
 * @jest-environment jsdom
 * @jest-environment-options {"url":"https://metravel.by/"}
 */

import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react';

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

// Jest does not apply Metro's `.web.tsx` resolution for lazy imports.
jest.mock('@/components/travel/FullscreenGallery', () => ({
  __esModule: true,
  default: require('@/components/travel/FullscreenGallery.web').default,
}));

jest.mock('@/components/ui/ImageCardMedia', () => ({
  __esModule: true,
  default: ({ src, alt }: { src?: string; alt?: string }) => <img src={src} alt={alt} />,
}));

describe('StableContent (web) link styles', () => {
  const originalUserAgent = window.navigator.userAgent;

  const setPlatformOs = (os: string) => {
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
  };

  const setUserAgent = (value: string) => {
    Object.defineProperty(window.navigator, 'userAgent', {
      value,
      configurable: true,
    });
  };

  beforeEach(() => {
    setPlatformOs('web');
    setUserAgent(originalUserAgent);
    const existing = typeof document !== 'undefined'
      ? document.getElementById('travel-rich-text-styles')
      : null;
    if (existing?.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  });

  beforeAll(async () => {
    StableContent = (await import('@/components/travel/StableContent.web')).default;
  });

  afterEach(() => {
    const existing = typeof document !== 'undefined'
      ? document.getElementById('travel-rich-text-styles')
      : null;
    if (existing?.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  });

  it('scrolls to internal hash anchors on click', async () => {
    const scrollIntoView = jest.fn();
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;

    try {
      const { container } = render(
        <StableContent
          html={'<p><a href="#section-1">Перейти</a></p><h2><span id="section-1">Секция 1</span></h2>'}
          contentWidth={700}
        />
      );

      await waitFor(() => {
        expect(container.querySelector('.travel-rich-text a[href="#section-1"]')).toBeTruthy();
        expect(container.querySelector('#section-1')).toBeTruthy();
      });

      const anchor = container.querySelector('.travel-rich-text a[href="#section-1"]') as HTMLAnchorElement | null;
      expect(anchor).toBeTruthy();

      fireEvent.click(anchor!);

      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
      expect(window.location.hash).toBe('#section-1');
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it('preserves accessible FAQ disclosure markup and native toggle behavior', async () => {
    const { container } = render(
      <StableContent
        html="<details><summary>Когда ехать?</summary><p>Весной.</p></details>"
        contentWidth={700}
      />
    );

    await waitFor(() => {
      expect(container.querySelector('.travel-rich-text details')).toBeTruthy();
    });

    const details = container.querySelector('.travel-rich-text details') as HTMLDetailsElement;
    const summary = details.querySelector('summary') as HTMLElement;
    expect(details.open).toBe(false);
    expect(summary.textContent).toContain('Когда ехать?');

    fireEvent.click(summary);
    expect(details.open).toBe(true);

    fireEvent.click(summary);
    expect(details.open).toBe(false);
  });

  it('prepares a bounded photo association immediately and retains lightbox descendants', async () => {
    const text = 'Река проходит вдоль старого парка, где можно гулять по тропинкам и любоваться долиной. ';
    const { container } = render(
      <StableContent
        html={`<h3>Река</h3><p>${text}<a href="#next">Дальше</a></p><p class="img-float-right"><img src="https://example.com/river.jpg" alt="Речная долина" /></p><h2 id="next">Усадьбы</h2>`}
        contentWidth={1080}
        serverSanitized
        fullWidth
      />
    );
    const group = container.querySelector('.rich-inline-photo-flow')!;
    expect(group).toBeTruthy();
    expect(group.querySelectorAll('img')).toHaveLength(1);
    expect(group.querySelectorAll('a[href="#next"]')).toHaveLength(1);
    expect(group.querySelector('img')?.getAttribute('alt')).toBe('Речная долина');
    expect(group.textContent).toBe(text + 'Дальше');
    expect(group.nextElementSibling?.tagName).toBe('H2');
    expect(group.querySelector('.rich-image-frame img')).toBeTruthy();
    fireEvent.click(group.querySelector('img')!);
    await waitFor(() => {
      expect(document.querySelector('[data-testid="travel-fullscreen-gallery"]')).toBeTruthy();
    });
    fireEvent.keyUp(window, { key: 'Escape' });
    await waitFor(() => {
      expect(document.querySelector('[data-testid="travel-fullscreen-gallery"]')).toBeNull();
    });
  });

  it.each(['Enter', ' '])('opens a grouped photo with %s and restores its keyboard focus on close', async key => {
    const overflow = document.body.style.overflow;
    const text = 'Река проходит вдоль парка, где можно гулять по тропинкам и любоваться долиной. ';
    const { container } = render(<StableContent html={`<p>${text}</p><p class="img-float-right"><img src="https://example.com/river.jpg" width="600" height="900" alt="Речная долина" /></p><h2>Усадьбы</h2>`} contentWidth={1080} serverSanitized fullWidth />);
    const image = container.querySelector('.rich-inline-photo-flow img') as HTMLImageElement;
    expect(image.getAttribute('role')).toBe('button');
    expect(image.tabIndex).toBe(0);
    expect(image.getAttribute('aria-label')).toContain('Речная долина');
    image.focus();
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    fireEvent(image, event);
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => { expect(document.querySelector('[data-testid="travel-fullscreen-gallery"]')).toBeTruthy(); });
    expect(container.querySelector('.rich-inline-photo-flow img')).toBe(image);
    expect(image.getAttribute('role')).toBe('button');
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyUp(window, { key: 'Escape' });
    await waitFor(() => { expect(document.querySelector('[data-testid="travel-fullscreen-gallery"]')).toBeNull(); });
    expect(container.querySelector('.rich-inline-photo-flow img')).toBe(image);
    expect(document.activeElement).toBe(image);
    expect(document.body.style.overflow).toBe(overflow);
  });

  it('keeps author and localized image/video controls separate across EN and PL without losing gallery focus (#3644)', async () => {
    const i18n = (await import('@/i18n/instance')).default;
    const html = '<p>Авторский текст.</p><p><img lang="ru" src="https://example.com/river.jpg" alt="Речная долина" /></p>'
      + '<p><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe></p>';
    await act(async () => { await i18n.changeLanguage('en'); });
    const view = render(<StableContent html={html} lang="ru" contentWidth={700} serverSanitized />);
    const paragraph = view.container.querySelector('p')!;
    const photo = view.container.querySelector<HTMLImageElement>('img[alt="Речная долина"]')!;
    const control = view.container.querySelector<HTMLButtonElement>('.rich-image-keyboard-control')!;
    const video = view.container.querySelector<HTMLElement>('.yt-lite > [role="button"]')!;
    try {
      expect(paragraph.closest('[lang]')?.getAttribute('lang')).toBe('ru');
      expect(photo.closest('[lang]')?.getAttribute('lang')).toBe('ru');
      expect(photo.getAttribute('tabindex')).toBeNull();
      expect(photo.getAttribute('role')).toBeNull();
      expect(control.lang).toBe('en');
      expect(control.getAttribute('aria-label')).toBe('Open image: Route image 1');
      expect(video.lang).toBe('en');
      expect(video.getAttribute('aria-label')).toBe('Watch video');

      control.focus();
      await act(async () => { await i18n.changeLanguage('pl'); });
      expect(document.activeElement).toBe(control);
      expect(control.lang).toBe('pl');
      expect(control.getAttribute('aria-label')).toBe('Otwórz obraz: Obraz trasy 1');
      expect(video.lang).toBe('pl');
      expect(video.getAttribute('aria-label')).toBe('Obejrzyj wideo');
      expect(photo.getAttribute('alt')).toBe('Речная долина');
      expect(photo.closest('[lang]')?.getAttribute('lang')).toBe('ru');

      fireEvent.click(control);
      await waitFor(() => expect(document.querySelector('[data-testid="travel-fullscreen-gallery"]')).toBeTruthy());
      fireEvent.keyUp(window, { key:'Escape' });
      await waitFor(() => expect(document.querySelector('[data-testid="travel-fullscreen-gallery"]')).toBeNull());
      expect(document.activeElement).toBe(control);

      view.rerender(<StableContent html={html} contentWidth={700} serverSanitized />);
      expect(view.container.querySelector('.rich-image-keyboard-control')).toBeNull();
      expect(view.container.querySelector('.travel-rich-text')?.hasAttribute('lang')).toBe(false);
      expect(photo.getAttribute('lang')).toBe('ru');
      expect(photo.getAttribute('role')).toBe('button');
      expect(video.lang).toBe('pl');
      view.unmount();
      expect(photo.getAttribute('role')).toBeNull();
      expect(photo.getAttribute('tabindex')).toBeNull();
      expect(photo.getAttribute('aria-label')).toBeNull();
      expect(photo.getAttribute('lang')).toBe('ru');
    } finally {
      view.unmount();
      await act(async () => { await i18n.changeLanguage('ru'); });
    }
  });

  it('resolves forward ownership before any backward reorder in the production preparation pipeline', () => {
    const paragraph = (name: string) => `<p>${name}: достаточно длинный рассказ о прогулке по старому городу и дороге вдоль речной долины.</p>`;
    const photo = (src: string, side: string) => `<p class="img-float-${side}"><img src="https://example.com/${src}" width="600" height="900" alt="${src}" /></p>`;
    const { container } = render(<StableContent html={photo('one.jpg', 'left') + paragraph('Первый') + paragraph('Второй') + photo('two.jpg', 'right') + '<h2>Конец</h2>'} contentWidth={1080} serverSanitized fullWidth />);
    const groups = container.querySelectorAll('.rich-inline-photo-flow');
    expect(groups).toHaveLength(1);
    expect(groups[0].textContent).toContain('Первый:');
    expect(groups[0].textContent).toContain('Второй:');
    expect(container.querySelector('img[alt="two.jpg"]')?.closest('.rich-inline-photo-flow')).toBeNull();
    expect(Array.from(container.querySelectorAll('img')).map(image => image.alt)).toEqual(['one.jpg', 'two.jpg']);
    expect(container.querySelectorAll('.rich-inline-photo-flow p:not([class*="img-float"])')).toHaveLength(2);
  });

  it('keeps externally linked images as links without adding a nested lightbox button', () => {
    const { container } = render(<StableContent html='<p><a href="https://example.com/full.jpg"><img src="https://example.com/thumb.jpg" alt="Linked photo" /></a></p>' contentWidth={700} serverSanitized />);
    const image = container.querySelector('img')!;
    expect(image.getAttribute('role')).toBeNull();
    expect(image.getAttribute('tabindex')).toBeNull();
    fireEvent.keyDown(image, { key: 'Enter' });
    expect(document.querySelector('[data-testid="travel-fullscreen-gallery"]')).toBeNull();
    expect(image.closest('a')?.getAttribute('href')).toBe('https://example.com/full.jpg');
  });

  it('restores direct travel hash navigation with returnTo query on first render', async () => {
    const scrollIntoView = jest.fn();
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    window.history.replaceState(null, '', '/travels/krakovskie-dolinki?returnTo=%2Fsearch#bedkowska');

    try {
      const html = [
        '<ul>',
        '<li><a href="#kobylanska">Кобылянская долина</a></li>',
        '<li><a href="#bolechowicka">Болеховицкая долина</a></li>',
        '<li><a href="#bedkowska">Бендковская долина</a></li>',
        '</ul>',
        '<h2>1. Кобылянская долина / Dolina Kobylańska</h2>',
        '<h2>2. Болеховицкая долина / Dolina Bolechowicka</h2>',
        '<h2>3. Бендковская долина / Dolina Będkowska</h2>',
      ].join('');

      const { container } = render(
        <StableContent html={html} contentWidth={700} />
      );

      await waitFor(() => {
        expect(container.querySelector('#bedkowska')).toBeTruthy();
      });

      await waitFor(() => {
        expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
      });

      expect(window.location.search).toBe('?returnTo=%2Fsearch');
      expect(window.location.hash).toBe('#bedkowska');

      const heading = container.querySelector('#bedkowska');
      expect(heading?.textContent).toContain('Бендковская долина');
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView;
      window.history.replaceState(null, '', '/');
    }
  });

  it('injects CSS styles synchronously and keeps <a> tag in rendered HTML', async () => {
    const html = '<p>See <a href="https://example.com">Example</a></p>';

    const { container } = render(
      <StableContent html={html} contentWidth={700} />
    );

    const styleElImmediate = document.getElementById('travel-rich-text-styles') as HTMLStyleElement | null;
    expect(styleElImmediate).toBeTruthy();
    expect(String(styleElImmediate?.textContent || '')).toContain('.travel-rich-text a');

    await waitFor(() => {
      const styleEl = document.getElementById('travel-rich-text-styles') as HTMLStyleElement | null;
      expect(styleEl).toBeTruthy();
      expect(String(styleEl?.textContent || '')).toContain('.travel-rich-text a');
      expect(String(styleEl?.textContent || '')).toContain('text-decoration: underline');
    });

    const richText = container.querySelector('.travel-rich-text');
    expect(richText).toBeTruthy();
    expect(richText?.className).toBe('travel-rich-text');
    expect(richText?.innerHTML).toMatch(
      /href="https:\/\/example\.com\/?"/
    );
    expect(richText?.innerHTML).toContain('>Example<');
  });

  // #3420: `<link rel=prefetch as=image>` уходит с `Accept` документа, а ответ
  // картинки несёт `Vary: Accept`, поэтому `<img>` качал тот же файл заново
  // (прод 14.11.2026: 32 410 B дважды на 1280). Кадр запрашивает только `<img>`.
  it('leaves the first body image to its own <img> and adds no speculative request', async () => {
    const raw = 'https://metravel.by/gallery/540/conversions/abc-detail_hd.jpg';
    const originalRequestIdleCallback = (window as any).requestIdleCallback;
    const idle = jest.fn((callback: () => void) => {
      callback();
      return 1;
    });
    (window as any).requestIdleCallback = idle;

    const { container, unmount } = render(
      <StableContent
        html={`<p><img src="${raw}" alt="Замок" /></p>`}
        contentWidth={700}
      />
    );

    try {
      window.dispatchEvent(new Event('load'));
      await waitFor(() => {
        expect(container.querySelector('img')?.getAttribute('src')).toContain('abc-detail_hd.jpg');
      });
      expect(document.querySelectorAll('link[rel="prefetch"], link[rel="preload"][as="image"]')).toHaveLength(0);
    } finally {
      unmount();
      (window as any).requestIdleCallback = originalRequestIdleCallback;
    }
  });

  it('renders standalone instagram post links as embeds in travel content on web', async () => {
    // The facade is rendered first, then lazily hydrated into the real Instagram iframe
    // by useStableContentWebEffects. Regression guard: a deleted hydration effect once
    // left these posts as static link cards.
    const html =
      '<p><a href="https://www.instagram.com/p/CScU4bJI2Ud/">https://www.instagram.com/p/CScU4bJI2Ud/</a></p>';

    const { container } = render(
      <StableContent html={html} contentWidth={700} />
    );

    await waitFor(() => {
      const iframe = container.querySelector('.travel-rich-text iframe[src*="instagram.com"]') as HTMLIFrameElement | null;
      expect(iframe).toBeTruthy();
      expect(container.querySelector('.travel-rich-text .rich-social-card--instagram')).toBeNull();
      expect(iframe?.getAttribute('src')).toBe(
        'https://www.instagram.com/p/CScU4bJI2Ud/embed/?omitscript=true&hidecaption=1'
      );
    });
  });

  it('keeps instagram posts as openable facade links on iOS Safari', async () => {
    setUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    );

    const html =
      '<p><a href="https://www.instagram.com/p/CScU4bJI2Ud/">https://www.instagram.com/p/CScU4bJI2Ud/</a></p>';

    const { container } = render(
      <StableContent html={html} contentWidth={700} />
    );

    await waitFor(() => {
      const facade = container.querySelector('.travel-rich-text .ig-lite') as HTMLDivElement | null;
      const link = container.querySelector('.travel-rich-text .ig-lite__title') as HTMLAnchorElement | null;

      expect(facade).toBeTruthy();
      expect(container.querySelector('.travel-rich-text iframe[src*="instagram.com"]')).toBeNull();
      expect(link?.getAttribute('href')).toBe('https://www.instagram.com/p/CScU4bJI2Ud/');
      expect(link?.getAttribute('target')).toBe('_blank');
    });
  });

  it('caps concurrently mounted instagram embeds (windowing) so embed-heavy pages stay light', async () => {
    // Articles that are lists of Instagram posts can have dozens of embeds. Mounting all of
    // them as live cross-origin iframes hangs the page on slow networks. The effect keeps at
    // most CAP (5) embeds live and recycles the rest back to lightweight facades.
    const posts = [
      'CScU4bJI2Ud', 'CRTm_GpnjVR', 'CDTQ_swnx_-', 'CC_PGNTsCq4',
      'CNiIv2zl6oA', 'CVRxzQvIAv9', 'CZjbUNKrHl2', 'Bx_fqWBi9TW',
    ];
    const html = posts
      .map((id) => `<p><a href="https://www.instagram.com/p/${id}/">https://www.instagram.com/p/${id}/</a></p>`)
      .join('');

    const { container } = render(
      <StableContent html={html} contentWidth={700} />
    );

    await waitFor(() => {
      const wrappers = container.querySelectorAll('.travel-rich-text .instagram-wrapper');
      const facades = container.querySelectorAll('.travel-rich-text .ig-lite');
      // at least one mounted (hydration works) but never more than CAP live at once
      expect(wrappers.length).toBeGreaterThanOrEqual(1);
      expect(wrappers.length).toBeLessThanOrEqual(5);
      // the overflow posts stayed/returned to lightweight facades (recycling happened)
      expect(facades.length).toBeGreaterThanOrEqual(1);
      // every post is accounted for as either a live embed or a facade
      expect(wrappers.length + facades.length).toBe(posts.length);
    });
  });

  it('renders instagram stories as visible fallback cards instead of blank embeds', async () => {
    const html = '<p>https://www.instagram.com/stories/metravelby/1234567890123456789/</p>';

    const { container } = render(
      <StableContent html={html} contentWidth={700} />
    );

    await waitFor(() => {
      const card = container.querySelector('.travel-rich-text .rich-social-card--instagram') as HTMLDivElement | null;
      const link = container.querySelector('.travel-rich-text .rich-social-card__title') as HTMLAnchorElement | null;
      expect(card).toBeTruthy();
      expect(container.querySelector('.travel-rich-text iframe[src*="instagram.com"]')).toBeNull();
      expect(link?.getAttribute('href')).toBe('https://www.instagram.com/stories/metravelby/1234567890123456789/');
      expect(link?.textContent).toContain('История');
    });
  });

  it('opens inline image in the zoomable fullscreen gallery and closes it', async () => {
    const { container } = render(
      <StableContent
        html={'<p><img src="https://example.com/photo.jpg" width="800" height="600" alt="Горы" /></p>'}
        contentWidth={700}
      />
    );

    await waitFor(() => {
      expect(container.querySelector('.travel-rich-text img')).toBeTruthy();
    });

    const inlineImage = container.querySelector('.travel-rich-text img') as HTMLImageElement | null;
    expect(inlineImage).toBeTruthy();

    fireEvent.click(inlineImage!);

    await waitFor(() => {
      const lightbox = document.querySelector('[data-testid="travel-fullscreen-gallery"]');
      expect(lightbox).toBeTruthy();
      const zoomableImage = document.querySelector('[data-testid="travel-zoomable-image"]');
      expect(zoomableImage?.getAttribute('aria-label')).toContain('Горы');
    });

    const zoomableImage = document.querySelector('[data-testid="travel-zoomable-image"]') as HTMLDivElement;
    const dispatchPointer = (type: string, pointerId: number, clientX: number, clientY: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX, clientY });
      Object.defineProperty(event, 'pointerId', { value: pointerId });
      fireEvent(zoomableImage, event);
    };
    dispatchPointer('pointerdown', 1, 100, 200);
    dispatchPointer('pointerdown', 2, 200, 200);
    dispatchPointer('pointermove', 2, 300, 200);
    expect(Number(zoomableImage.getAttribute('data-zoom-scale'))).toBeGreaterThan(1);

    const closeButton = document.querySelector('button[aria-label="Закрыть галерею"]') as HTMLButtonElement | null;
    expect(closeButton).toBeTruthy();

    fireEvent.click(closeButton!);

    await waitFor(() => {
      expect(document.querySelector('[data-testid="travel-fullscreen-gallery"]')).toBeNull();
    });
  });

  it('opens all rich-text photos and starts on the tapped photo', async () => {
    const { container } = render(
      <StableContent
        html={[
          '<p><img src="https://example.com/one.jpg" width="800" height="600" alt="Первое фото" /></p>',
          '<p><img src="https://example.com/two.jpg" width="800" height="600" alt="Второе фото" /></p>',
          '<p><img src="https://example.com/three.jpg" width="800" height="600" alt="Третье фото" /></p>',
        ].join('')}
        contentWidth={700}
      />
    );

    await waitFor(() => {
      expect(container.querySelectorAll('.travel-rich-text img')).toHaveLength(3);
    });

    fireEvent.click(container.querySelectorAll('.travel-rich-text img')[1]);

    await waitFor(() => {
      expect(document.querySelector('[data-testid="travel-fullscreen-gallery-counter"]')?.textContent).toContain('2 / 3');
      expect(document.querySelector('[aria-label*="Второе фото"]')).toBeTruthy();
    });
  });

  it('opens only one fullscreen gallery when multiple rich-text instances are mounted', async () => {
    const { container } = render(
      <>
        <StableContent
          html={'<p><img src="https://example.com/one.jpg" width="800" height="600" alt="Первое фото" /></p>'}
          contentWidth={700}
        />
        <StableContent
          html={'<p><img src="https://example.com/two.jpg" width="800" height="600" alt="Второе фото" /></p>'}
          contentWidth={700}
        />
      </>
    );

    await waitFor(() => {
      expect(container.querySelectorAll('.travel-rich-text img')).toHaveLength(2);
    });

    fireEvent.click(container.querySelector('.travel-rich-text img')!);

    await waitFor(() => {
      expect(document.querySelectorAll('[data-testid="travel-fullscreen-gallery"]')).toHaveLength(1);
    });
  });

  // #1213: на web слот тела статьи держит РОВНО один растр. Прежняя версия этого
  // теста требовала обратного — что после загрузки появляется CSS-фон с той же
  // фотографией; именно он качал файл вторым запросом (замер прода 2026-08-03:
  // +29 681 B и +174 748 B на фото) вопреки контракту #1208.
  it('takes only geometry from a loaded description image, never a second raster', async () => {
    const { container } = render(
      <StableContent
        html={[
          // Без объявленных размеров: слот резервируется под 800×450, а реальные
          // пропорции кадра приходят с загрузкой (#1188).
          '<p><img src="https://example.com/one.jpg" alt="One" /></p>',
          // Абзац между фото: иначе соседние картинки собираются в общую журнальную
          // сетку, где геометрию задаёт обёртка раскладки, а не отдельный кадр.
          '<p>Текст между фотографиями.</p>',
          '<p><img src="https://example.com/two.jpg" width="600" height="900" alt="Two" /></p>',
        ].join('')}
        contentWidth={700}
      />
    );

    await waitFor(() => {
      const richText = container.querySelector('.travel-rich-text');
      expect(richText).toBeTruthy();
      // Класс рамки — токен в списке, а не обязательно первый: одиночному фото
      // раскладка дописывает свои классы (`img-single-wide` / `img-float-*`) перед ним.
      expect(richText?.querySelector('.rich-image-frame')).toBeTruthy();
      expect(richText?.innerHTML).not.toContain('--travel-rich-image:url');
      expect(richText?.innerHTML).toContain('--travel-rich-image-aspect:800/450');
    });

    const firstImage = container.querySelector('.travel-rich-text img') as HTMLImageElement;
    const firstFrame = firstImage.closest('.rich-image-frame') as HTMLElement;
    Object.defineProperty(firstImage, 'naturalWidth', { value: 374, configurable: true });
    Object.defineProperty(firstImage, 'naturalHeight', { value: 499, configurable: true });
    Object.defineProperty(firstImage, 'complete', { value: true, configurable: true });
    fireEvent.load(firstImage);

    // Загрузка фотографии не имеет права породить второй растр того же слота:
    // ни CSS-переменной с URL, ни любого другого упоминания файла в стиле рамки.
    await waitFor(() => {
      expect(firstFrame.style.getPropertyValue('--travel-rich-image')).toBe('');
    });
    expect(firstFrame.getAttribute('style') || '').not.toContain('example.com/one.jpg');

    const styleEl = document.getElementById('travel-rich-text-styles') as HTMLStyleElement | null;
    expect(styleEl).toBeTruthy();
    const css = String(styleEl?.textContent || '');
    expect(css).not.toContain('background-image: var(--travel-rich-image)');
    expect(css).not.toContain('.rich-image-frame::before');
    expect(css).toContain('aspect-ratio: var(--travel-rich-image-aspect, 16 / 9);');
    expect(css).toContain('object-fit: contain;');
    expect(css).toContain('min-width: min(60vw, 100%) !important;');
    // Mobile: justified rows collapse into a single-column photo stream.
    expect(css).toContain('flex-direction: column;');
    expect(css).toContain('max-height: 70vh !important;');
    expect(css).not.toContain('object-fit: cover;');
  });

  it('adds spacing between consecutive inline images rendered inside one paragraph', async () => {
    render(
      <StableContent
        html={'<p><img src="https://example.com/one.jpg" width="800" height="600" alt="One" /><img src="https://example.com/two.jpg" width="800" height="600" alt="Two" /></p>'}
        contentWidth={700}
      />
    );

    await waitFor(() => {
      const styleEl = document.getElementById('travel-rich-text-styles') as HTMLStyleElement | null;
      expect(styleEl).toBeTruthy();
      const css = String(styleEl?.textContent || '');
      expect(css).toContain('.travel-rich-text p > img + img');
      expect(css).toContain('margin-top: 18px !important;');
    });
  });
});
