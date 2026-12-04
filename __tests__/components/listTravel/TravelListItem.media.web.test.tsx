import { getAllHosts } from '@/__tests__/helpers/hostQueries'
import React from 'react';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { FavoritesProvider } from '@/context/FavoritesProvider';
import TravelListItem from '@/components/listTravel/TravelListItem';
import {
  CARD_TOP_SLOT_INSET,
  CARD_TOP_SLOT_Z_INDEX,
} from '@/components/ui/unifiedTravelCardTokens';
import { normalizeToTravel } from '@/components/profile/travelNormalize';
import { getTravelDetailsListColumnWidth } from '@/components/travel/utils/travelDetailsListLayout';
import type { Travel } from '@/types/types';

const mockUnifiedTravelCard = jest.fn<any, [any]>(() => null);

jest.mock('@/components/ui/UnifiedTravelCard', () => ({
  __esModule: true,
  default: (props: any) => mockUnifiedTravelCard(props),
}));

jest.mock('expo-router', () => {
  const push = jest.fn();
  return {
    router: { push },
    useRouter: () => ({ push }),
    usePathname: () => '',
  };
});

jest.mock('@/components/travel/FavoriteButton', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('react-native/Libraries/Utilities/Platform', () => ({
  __esModule: true,
  default: {
    OS: 'web',
    select: jest.fn((obj) => obj.web || obj.default),
  },
  OS: 'web',
  select: jest.fn((obj) => obj.web || obj.default),
}));

const baseTravel: Travel = {
  id: 1,
  name: 'Test travel',
  slug: 'test-travel',
  travel_image_thumb_url: 'https://example.com/image.jpg',
  url: '/travels/test-travel',
  userName: 'Author',
  userIds: '42',
  countryName: 'Беларусь',
  countUnicIpView: '12',
  gallery: [],
  travelAddress: [],
  year: '',
  monthName: '',
  number_days: 0,
  companions: [],
  countryCode: '',
} as any;

const createTestClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

const renderItem = async (props: Partial<React.ComponentProps<typeof TravelListItem>> = {}) => {
  const queryClient = createTestClient();

  const createItem = (nextProps: Partial<React.ComponentProps<typeof TravelListItem>>) => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <FavoritesProvider>
          <TravelListItem
            travel={baseTravel}
            currentUserId={null}
            isSuperuser={false}
            isMetravel={false}
            isMobile={false}
            {...nextProps}
          />
        </FavoritesProvider>
      </AuthProvider>
    </QueryClientProvider>
  );

  const rendered = await render(createItem(props));
  return {
    ...rendered,
    rerenderItem: async (nextProps: Partial<React.ComponentProps<typeof TravelListItem>>) => {
      const nextTree = createItem(nextProps);
      const rerenderAsync = (rendered as { rerenderAsync?: (ui: React.ReactElement) => Promise<void> }).rerenderAsync;
      if (rerenderAsync) {
        await rerenderAsync(nextTree);
        return;
      }
      await rendered.rerender(nextTree);
    },
  };
};

describe('TravelListItem media props on web', () => {
  const originalUserAgent = window.navigator.userAgent;
  const originalMaxTouchPoints = window.navigator.maxTouchPoints;
  const originalApiUrl = process.env.EXPO_PUBLIC_API_URL;

  beforeEach(() => {
    mockUnifiedTravelCard.mockClear();
    process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by/api';
  });

  afterEach(() => {
    process.env.EXPO_PUBLIC_API_URL = originalApiUrl;
    Object.defineProperty(window.navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true,
    });
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      value: originalMaxTouchPoints,
      configurable: true,
    });
  });

  it('keeps blur background enabled for default list cards', async () => {
    await renderItem();

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props).toBeTruthy();
    expect(props.mediaProps?.blurBackground).toBe(true);
  });

  it('renders default list cards without inset media shell gaps', async () => {
    await renderItem();

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props).toBeTruthy();
    expect(props.insetMedia).toBe(false);
  });

  it('delegates non-selectable web navigation to the real anchor wrapper', async () => {
    await renderItem();

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props.webNavigationOwner).toBe('external');
  });

  it('keeps selectable web cards owned by their checkbox action', async () => {
    await renderItem({ selectable: true });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props.webNavigationOwner).toBeUndefined();
    expect(props.webPressableProps).toMatchObject({
      role: 'checkbox',
      tabIndex: 0,
    });
  });

  it('does not pass a fixed width to the web card when grid slot already controls layout', async () => {
    await renderItem({ cardWidth: 320, viewportWidth: 1280 });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props).toBeTruthy();
    expect(props.width).toBeUndefined();
  });

  it('keeps search-card media hidden until decode on iPhone Safari', async () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      configurable: true,
    });
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      value: 5,
      configurable: true,
    });

    await renderItem({ isFirst: true, isMobile: true });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props).toBeTruthy();
    expect(props.mediaProps?.revealOnLoadOnly).toBe(true);
  });

  it('decode-gates every web search card and keeps non-critical requests low priority', async () => {
    await renderItem({ isFirst: false, isMobile: false });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props).toBeTruthy();
    expect(props.mediaProps?.revealOnLoadOnly).toBe(true);
    expect(props.mediaProps?.priority).toBe('low');
    expect(props.mediaProps?.loading).toBe('eager');
    expect(props.mediaProps).not.toHaveProperty('prefetch');
    expect(props.mediaProps?.placeholderSrc).toBeUndefined();
  });

  it('keeps only the first row high priority', async () => {
    await renderItem({ isFirst: true });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props.mediaProps?.priority).toBe('high');
    expect(props.mediaProps?.loading).toBe('eager');
    expect(props.mediaProps).not.toHaveProperty('prefetch');
  });

  it('applies the catalog lazy policy through the memo boundary after scrolling', async () => {
    const { rerenderItem } = await renderItem({ isFirst: true, mediaLoading: 'eager' });

    expect(mockUnifiedTravelCard.mock.calls.at(-1)?.[0]?.mediaProps?.loading).toBe('eager');

    await rerenderItem({ isFirst: false, mediaLoading: 'lazy' });

    expect(mockUnifiedTravelCard).toHaveBeenCalledTimes(2);
    expect(mockUnifiedTravelCard.mock.calls.at(-1)?.[0]?.mediaProps).toMatchObject({
      loading: 'lazy',
      priority: 'low',
      retainWebRequestOnRecycle: true,
    });
  });

  it('uses compact owner controls on mobile web cards', async () => {
    const { getByTestId } = await renderItem({ currentUserId: '42', isMobile: true });

    // На web админ-кнопки живут СНАРУЖИ якоря карточки (#1626), поэтому в пропах
    // `UnifiedTravelCard` их больше нет — ищем их в отрисованном дереве.
    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props?.leftTopSlot).toBeNull();

    const adminStyle = StyleSheet.flatten(getByTestId('admin-actions').props.style);
    expect(adminStyle.top).toBe(8);
    expect(adminStyle.left).toBe(8);
    expect(adminStyle.paddingHorizontal).toBe(5);
  });

  it('passes backend media variants without requesting a separate lqip on web', async () => {
    await renderItem({
      travel: {
        ...baseTravel,
        media: {
          cover: {
            id: 11,
            lqip_url: '/gallery/11/cover.webp?w=32&q=35&fit=cover',
            variants: {
              thumb_160: '/gallery/11/cover.webp?w=160&q=70&fit=cover',
              thumb_320: '/gallery/11/cover.webp?w=320&q=72&fit=cover',
              card_640: '/gallery/11/cover.webp?w=640&q=75&fit=cover',
            },
            sizes_hint: '(max-width: 768px) 100vw, 320px',
          },
          gallery: null,
          address_images: null,
        },
      } as any,
      viewportWidth: 1280,
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props).toBeTruthy();
    expect(props.mediaProps?.placeholderSrc).toBeUndefined();
    // #1285: карточка просит явное качество, поэтому `q` манифеста переписывается
    // (замер прода: −21…23 % байт без видимой потери).
    expect(props.mediaProps?.webResponsiveSource?.src).toBe(
      'https://metravel.by/gallery/11/cover.webp?w=640&q=70&fit=cover',
    );
    expect(props.mediaProps?.webResponsiveSource?.srcSet).toContain('160w');
    expect(props.mediaProps?.webResponsiveSource?.srcSet).toContain('320w');
    expect(props.mediaProps?.webResponsiveSource?.srcSet).toContain('640w');
  });

  it('does not advertise cover candidates wider than the card needs', async () => {
    await renderItem({
      travel: {
        ...baseTravel,
        media: {
          cover: {
            id: 12,
            variants: {
              thumb_160: '/gallery/12/cover.webp?w=160',
              thumb_320: '/gallery/12/cover.webp?w=320',
              card_480: '/gallery/12/cover.webp?w=480',
              card_640: '/gallery/12/cover.webp?w=640',
              card_720: '/gallery/12/cover.webp?w=720',
              card_960: '/gallery/12/cover.webp?w=960',
            },
          },
          gallery: null,
          address_images: null,
        },
      } as any,
      cardWidth: 408,
      viewportWidth: 1280,
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    const srcSet: string = props.mediaProps?.webResponsiveSource?.srcSet ?? '';
    // На DPR 2 браузер берёт самого широкого кандидата, который влезает в `sizes`.
    // Лестница выше 640w тянула в бокс ~390 px почти оригинал (≈3 МБ обложек на
    // страницу выдачи) и душила fetch следующей страницы.
    expect(srcSet).toContain('640w');
    expect(srcSet).not.toContain('720w');
    expect(srcSet).not.toContain('960w');
  });

  it('keeps a candidate that covers cards wider than the default ladder cap', async () => {
    await renderItem({
      travel: {
        ...baseTravel,
        media: {
          cover: {
            id: 13,
            variants: {
              thumb_320: '/gallery/13/cover.webp?w=320',
              card_480: '/gallery/13/cover.webp?w=480',
              card_640: '/gallery/13/cover.webp?w=640',
              card_720: '/gallery/13/cover.webp?w=720',
              card_960: '/gallery/13/cover.webp?w=960',
            },
          },
          gallery: null,
          address_images: null,
        },
      } as any,
      cardWidth: 700,
      viewportWidth: 1600,
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    const srcSet: string = props.mediaProps?.webResponsiveSource?.srcSet ?? '';
    // Обрезать лестницу строго по `<= maxWidth` нельзя: карточке 700 px достался
    // бы 640w, то есть картинка мельче собственного бокса.
    expect(srcSet).toContain('720w');
    expect(srcSet).not.toContain('960w');
  });

  it('forwards backend blurhash instead of the generic card placeholder', async () => {
    await renderItem({
      travel: {
        ...baseTravel,
        media: {
          cover: {
            id: 11,
            blurhash: 'LEHL6nWB2yk8pyo0adR*.7kCMdnj',
            dominant_color: '#123456',
            lqip_url: '/gallery/11/cover-lqip.webp',
          },
        },
      } as any,
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props.mediaProps?.placeholderBlurhash).toBe('LEHL6nWB2yk8pyo0adR*.7kCMdnj');
    // Оба поля прокидываются вместе: web заливает поля цветом, native рисует blurhash.
    expect(props.mediaProps?.placeholderColor).toBe('#123456');
    expect(props.mediaProps?.placeholderSrc).toBeUndefined();
  });

  it('keeps the letterbox fill for a card built from the profile payload', async () => {
    // Профиль не отдаёт `Travel` напрямую: список проходит через
    // `normalizeToTravel`, и раньше тот терял `media`. Карточка оставалась без
    // `placeholderColor`, то есть без единственной web-подложки под
    // `contain`-фото — на телефоне фото висело на голом фоне карточки.
    const travel = normalizeToTravel({
      id: 21,
      name: 'Озеро Букувка',
      url: '/travels/ozero-bukuvka',
      travel_image_thumb_url: 'https://metravel.by/travel-image/21/thumb.webp',
      media: {
        cover: {
          id: 21,
          dominant_color: '#666b6d',
          variants: { card_640: '/travel-image/21/cover.webp?w=640' },
        },
      },
    });

    await renderItem({ travel, isMobile: true, viewportWidth: 390 });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props.mediaProps?.placeholderColor).toBe('#666b6d');
    expect(props.mediaProps?.webResponsiveSource?.src).toBe(
      'https://metravel.by/travel-image/21/cover.webp?w=640&q=70',
    );
  });

  // #1285: `sizes` объявляет ширину ОТРИСОВКИ обложки, а не ширину бокса.
  // #1487 сохранил это правило, но изменил саму отрисовку: слот берёт пропорции
  // обложки, поэтому квадратный кадр больше не жмётся к высоте ландшафтного
  // бокса и рисуется на всю ширину карточки — плоских полей не остаётся.
  it('квадратная обложка рисуется на всю ширину карточки и объявляет её в sizes', async () => {
    await renderItem({
      travel: {
        ...baseTravel,
        media: {
          cover: {
            id: 14,
            width: 800,
            height: 800,
            aspect_ratio: 1,
            srcset: [
              '/travel-image/14/conversions/c.webp?w=160 160w',
              '/travel-image/14/conversions/c.webp?w=320 320w',
              '/travel-image/14/conversions/c.webp?w=480 480w',
              '/travel-image/14/conversions/c.webp?w=640 640w',
              '/travel-image/14/conversions/c.webp?w=960 960w',
            ].join(', '),
          },
          gallery: null,
          address_images: null,
        },
      } as any,
      cardWidth: 320,
      imageHeight: 200,
      isMobile: true,
      viewportWidth: 412,
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    const source = props.mediaProps?.webResponsiveSource;
    expect(props.mediaAspectRatio).toBe(1);
    expect(source?.sizes).toBe('320px');
    // 320 CSS × DPR 2 = 640 → лестнице хватает 640w; кандидаты крупнее слоту не
    // нужны ни на одном DPR.
    expect(source?.srcSet).toContain('640w');
    expect(source?.srcSet).not.toContain('960w');
    expect(source?.src).toContain('q=70');
  });

  // #1544: списки travel-details («Рядом»/«Популярное») на desktop прокидывают
  // реальную ширину колонки (~403 px оценки сверху), а не фолбэк 720 от вьюпорта.
  // Обложка колонки объявляет `sizes` по колонке и не тянет ступень w=720/960.
  it('обложка колонки travel-details объявляет sizes по колонке, а не по вьюпорту 720', async () => {
    const columnWidth = getTravelDetailsListColumnWidth(1280, 3);
    await renderItem({
      travel: {
        ...baseTravel,
        media: {
          cover: {
            id: 17,
            width: 900,
            height: 900,
            aspect_ratio: 1,
            srcset: [
              '/travel-image/17/conversions/c.webp?w=160 160w',
              '/travel-image/17/conversions/c.webp?w=320 320w',
              '/travel-image/17/conversions/c.webp?w=480 480w',
              '/travel-image/17/conversions/c.webp?w=640 640w',
              '/travel-image/17/conversions/c.webp?w=720 720w',
              '/travel-image/17/conversions/c.webp?w=960 960w',
            ].join(', '),
          },
          gallery: null,
          address_images: null,
        },
      } as any,
      cardWidth: columnWidth,
      isMobile: false,
      viewportWidth: 1280,
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    const source = props.mediaProps?.webResponsiveSource;
    // Ширина отрисовки квадратной обложки = ширина колонки, а не 720.
    expect(source?.sizes).toBe(`${columnWidth}px`);
    expect(source?.sizes).not.toBe('720px');
    // На DPR 1 браузер берёт w=480 (>= колонки ~403); кандидат 960w слоту не нужен.
    expect(source?.srcSet).toContain('480w');
    expect(source?.srcSet).not.toContain('960w');
  });

  // Слот единый квадратный, поэтому кадр уже квадрата рисуется не на всю ширину:
  // действует прежнее правило #1285 — `sizes` считается по отрисовке.
  it('портретная обложка в квадратном слоте просит ступень по своей отрисовке', async () => {
    await renderItem({
      travel: {
        ...baseTravel,
        media: {
          cover: {
            id: 15,
            width: 640,
            height: 1138,
            aspect_ratio: 640 / 1138,
            srcset: [
              '/travel-image/15/conversions/c.webp?w=160 160w',
              '/travel-image/15/conversions/c.webp?w=320 320w',
              '/travel-image/15/conversions/c.webp?w=480 480w',
              '/travel-image/15/conversions/c.webp?w=640 640w',
            ].join(', '),
          },
          gallery: null,
          address_images: null,
        },
      } as any,
      cardWidth: 320,
      imageHeight: 200,
      isMobile: true,
      viewportWidth: 412,
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    const source = props.mediaProps?.webResponsiveSource;
    // Слот квадратный 320×320, кадр 9:16 рисуется как 180×320 — поле уходит в
    // заливку dominant_color, а ступень srcSet считается от 180, не от слота.
    // Потолок 180 × 1.8 = 324; 480/324 = 1.48 отфильтрован допуском лестницы,
    // вершина — 320w (0.99 от потолка).
    expect(props.mediaAspectRatio).toBe(1);
    expect(source?.sizes).toBe('180px');
    expect(source?.srcSet).toContain('320w');
    expect(source?.srcSet).not.toContain('480w');
    expect(source?.srcSet).not.toContain('640w');
    expect(source?.srcSet).not.toContain('960w');
  });

  // #1487: прежняя константа 480 для `home-featured` держалась на том, что
  // квадратную обложку ограничивала ВЫСОТА ландшафтного бокса (рисовалось
  // 316 px). Адаптивный слот это ограничение снял — крупная карточка
  // редакционной сетки главной рисуется на все ~643 px, и 480 превратилось бы
  // из оценки СВЕРХУ в занижение, то есть в мыло при DPR 1.
  it('крупная карточка главной не занижает объявленную ширину отрисовки', async () => {
    await renderItem({
      travel: {
        ...baseTravel,
        media: {
          cover: {
            id: 16,
            width: 914,
            height: 914,
            aspect_ratio: 1,
            srcset: [
              '/travel-image/16/conversions/c.webp?w=320 320w',
              '/travel-image/16/conversions/c.webp?w=480 480w',
              '/travel-image/16/conversions/c.webp?w=640 640w',
              '/travel-image/16/conversions/c.webp?w=720 720w',
              '/travel-image/16/conversions/c.webp?w=960 960w',
            ].join(', '),
          },
          gallery: null,
          address_images: null,
        },
      } as any,
      visualVariant: 'home-featured',
      imageHeight: 316,
      isMobile: false,
      viewportWidth: 1280,
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    const sizes = Number(String(props.mediaProps?.webResponsiveSource?.sizes).replace('px', ''));
    // Реальный слот крупной карточки на 1280 — 643 px (замер прода 2026-08-23).
    expect(sizes).toBeGreaterThanOrEqual(643);
    // И ширина слота уходит в сайзинг растра, иначе native остаётся без числа.
    expect(props.mediaSlotWidth).toBeGreaterThanOrEqual(643);
  });

  it('uses dominant color when the cover has no blurhash', async () => {
    await renderItem({
      travel: {
        ...baseTravel,
        media: { cover: { id: 11, blurhash: null, dominant_color: '#234567' } },
      } as any,
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props.mediaProps?.placeholderBlurhash).toBeUndefined();
    expect(props.mediaProps?.placeholderColor).toBe('#234567');
  });
});

describe('TravelListItem catalog return href (#3625)', () => {
  const anchorHref = (hostContainer: Parameters<typeof getAllHosts>[0]) => {
    const anchors = getAllHosts(hostContainer, (node) => node.type === 'a')
    return anchors[0]?.props?.href as string | undefined
  }

  it('rewrites the real card link when the filtered listing changes', async () => {
    const first = '/search?countries=1&sort=distance'
    const next = '/search?countries=2&companions=4&search=%D0%BA%D1%80%D0%B0%D0%BA%D0%BE%D0%B2&from=Krak%C3%B3w&from_lat=50.06465&from_lng=19.94498'
    const screen = await renderItem({ resultsReturnPath: first })

    expect(anchorHref(screen.container)).toBe(
      `/travels/test-travel?returnTo=${encodeURIComponent(first)}`,
    )

    await screen.rerenderItem({ resultsReturnPath: next })

    expect(anchorHref(screen.container)).toBe(
      `/travels/test-travel?returnTo=${encodeURIComponent(next)}`,
    )
  })
})

// #1626: карточка каталога на web — настоящий `<a>`. Интерактивные потомки внутри
// ссылки невалидны по HTML и дают три остановки Tab на карточку, поэтому кнопки
// действий рисуются соседями якоря. Кроме DOM-вложенности (её держит
// `e2e/travel-card-link-semantics.spec.ts`) гарантий здесь две: слоты не уходят в
// карточку, которая живёт ВНУТРИ якоря, и поднятая обёртка реально получает
// отступ карточки, а не `undefined`.
describe('TravelListItem card actions outside the anchor', () => {
  beforeEach(() => {
    mockUnifiedTravelCard.mockClear();
  });

  it('keeps both top slots out of the card and renders them next to the anchor', async () => {
    const { getByTestId, container: hostContainer } = await renderItem({
      currentUserId: '42',
      onDeletePress: jest.fn(),
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props?.leftTopSlot).toBeNull();
    expect(props?.rightTopSlot).toBeNull();
    // Якорь обязан остаться: без него подъём просто прячет кнопки.
    const anchors = getAllHosts(hostContainer, node => node.type === 'a');
    expect(anchors).toHaveLength(1);

    const adminActions = getByTestId('admin-actions');
    expect(anchors[0].queryAll((node: any) => node.props?.testID === 'admin-actions')).toHaveLength(0);

    // Поднятая обёртка — ближайший предок с `pointerEvents="box-none"` (сам
    // контейнер админ-кнопок этот проп не ставит).
    let hoistWrapper: any = adminActions.parent;
    while (hoistWrapper && hoistWrapper.props?.pointerEvents !== 'box-none') {
      hoistWrapper = hoistWrapper.parent;
    }
    expect(hoistWrapper).toBeTruthy();

    const hoistedStyle = StyleSheet.flatten(hoistWrapper.props.style);
    expect(hoistedStyle).toMatchObject({
      position: 'absolute',
      top: CARD_TOP_SLOT_INSET,
      left: CARD_TOP_SLOT_INSET,
      zIndex: CARD_TOP_SLOT_Z_INDEX,
    });
  });

  it('leaves the slots inside the card in selectable mode, where there is no anchor', async () => {
    const { queryByTestId, container: hostContainer } = await renderItem({
      currentUserId: '42',
      selectable: true,
    });

    const props = mockUnifiedTravelCard.mock.calls.at(-1)?.[0] as any;
    expect(props?.leftTopSlot).toBeTruthy();
    expect(hostContainer.queryAll(node => node.type === 'a')).toHaveLength(0);
    // Слот ушёл в карточку пропом, а не в дерево рядом с ней.
    expect(queryByTestId('admin-actions')).toBeNull();
  });
});
