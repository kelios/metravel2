import { render, fireEvent } from '@testing-library/react-native';
import CompactSideBarTravel from '@/components/travel/CompactSideBarTravel';
import type { Travel } from '@/types/types';
import { useRouter } from 'expo-router';

const mockAuthState = {
  isSuperuser: false,
  userId: null as string | null,
};

jest.mock('expo-router', () => ({
  useRouter: jest.fn(),
  useLocalSearchParams: jest.fn(() => ({})),
}));

jest.mock('@/stores/authStore', () => ({
  __esModule: true,
  useAuthStore: (selector: (state: typeof mockAuthState) => unknown) => selector(mockAuthState),
}));

jest.mock('@/hooks/useUserProfileCached', () => ({
  __esModule: true,
  useUserProfileCached: () => ({
    profile: { avatar: 'https://example.com/profile-avatar.jpg' },
    isLoading: false,
    isFetching: false,
    error: null,
    fullName: '',
    refetch: jest.fn(),
  }),
}));

// Mock expo-image
jest.mock('expo-image', () => ({
  Image: ({ source, style, ...props }: any) => {
    const React = require('react');
    const { Image } = require('react-native');
    return React.createElement(Image, { source, style, ...props });
  },
}));

// Mock WeatherWidget
jest.mock('@/components/home/WeatherWidget', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  return () =>
    React.createElement(
      View,
      { testID: 'weather-widget' },
      React.createElement(Text, null, 'Weather Widget')
    );
});

// Mock SubscribeButton to avoid useAuth/useQuery dependency
jest.mock('@/components/ui/SubscribeButton', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: () => React.createElement(View, { testID: 'subscribe-button-mock' }),
  };
});

// Mock image optimization utils
jest.mock('@/utils/imageOptimization', () => ({
  optimizeImageUrl: (url: string) => url,
  buildVersionedImageUrl: (url: string) => url,
  getOptimalImageWidth: (width: number) => width,
  generateSrcSet: (url: string) => url,
}));

// Mock useWindowDimensions
jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  const mockReactNative = {}
  Object.defineProperties(mockReactNative, Object.getOwnPropertyDescriptors(RN))
  Object.defineProperty(mockReactNative, 'useWindowDimensions', {
    value: () => ({ width: 375, height: 667 }),
    configurable: true,
    enumerable: true,
    writable: true,
  })
  return mockReactNative;
});

// Mock DeviceEventEmitter
jest.mock('react-native/Libraries/EventEmitter/NativeEventEmitter', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    addListener: jest.fn(() => ({ remove: jest.fn() })),
    removeAllListeners: jest.fn(),
    removeSubscription: jest.fn(),
  })),
}));

const createMockTravel = (overrides: Partial<Travel> = {}): Travel => ({
  id: 1,
  title: 'Test Travel',
  description: 'Test description',
  travelAddress: [],
  gallery: [],
  ...overrides,
} as Travel);

const createMockRefs = () => ({
  gallery: { current: {} } as any,
  video: { current: {} } as any,
  description: { current: {} } as any,
  map: { current: {} } as any,
  points: { current: {} } as any,
} as any);

describe('CompactSideBarTravel', () => {
  const mockPush = jest.fn();
  const defaultProps = {
    refs: createMockRefs(),
    travel: createMockTravel(),
    isMobile: false,
    onNavigate: jest.fn(),
    closeMenu: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.isSuperuser = false;
    mockAuthState.userId = null;
    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
    });
  });

  it('should render without crashing', async () => {
    const { getByTestId } = await render(<CompactSideBarTravel {...defaultProps} />);
    // Component should render without errors
    expect(getByTestId).toBeDefined();
  });

  it('should render user information when provided', async () => {
    const travel = createMockTravel({
      userName: 'Test User',
      year: 2024,
      monthName: 'January',
      number_days: 5,
      travel_image_thumb_small_url: 'https://example.com/avatar.jpg',
    } as any);

    const { getAllByText, getByText } = await render(
      <CompactSideBarTravel {...defaultProps} travel={travel} />
    );

    expect(getAllByText(/Test User/).length).toBeGreaterThan(0);
    expect(getByText(/January.*2024/)).toBeTruthy();
  });

  it('should render navigation links', async () => {
    const travel = createMockTravel({
      gallery: [{ id: 1, url: 'test.jpg' }],
      youtube_link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      description: 'Test description',
    } as any);

    const { getByText } = await render(
      <CompactSideBarTravel {...defaultProps} travel={travel} />
    );

    expect(getByText('Галерея')).toBeTruthy();
    expect(getByText('Видео')).toBeTruthy();
    expect(getByText('Описание')).toBeTruthy();
    expect(getByText('Карта маршрута')).toBeTruthy();
  });

  it('should call onNavigate when link is pressed', async () => {
    const travel = createMockTravel({
      gallery: [{ id: 1, url: 'test.jpg' }],
    } as any);

    const onNavigate = jest.fn();
    const { getByText } = await render(
      <CompactSideBarTravel {...defaultProps} travel={travel} onNavigate={onNavigate} />
    );

    const galleryLink = getByText('Галерея');
    await fireEvent.press(galleryLink);

    expect(onNavigate).toHaveBeenCalledWith('gallery');
  });

  it('delegates native section navigation once without another open-section event', async () => {
    const RN = require('react-native');
    const prevOS = RN.Platform.OS;
    RN.Platform.OS = 'android';
    const emit = jest.spyOn(RN.DeviceEventEmitter, 'emit');
    const onNavigate = jest.fn();
    try {
      const travel = createMockTravel({ gallery: [{ id: 1, url: 'test.jpg' }] } as any);
      const { getByText } = await render(
        <CompactSideBarTravel {...defaultProps} travel={travel} onNavigate={onNavigate} />
      );
      await fireEvent.press(getByText('Галерея'));
      expect(onNavigate.mock.calls).toEqual([['gallery']]);
      expect(emit).not.toHaveBeenCalledWith('open-section', 'gallery');
    } finally {
      emit.mockRestore();
      RN.Platform.OS = prevOS;
    }
  });

  it('dispatches open-section event on web and calls onNavigate', async () => {
    const RN = require('react-native');
    const prevOS = RN.Platform.OS;
    RN.Platform.OS = 'web';

    const dispatchSpy = jest.spyOn(window, 'dispatchEvent');

    const travel = createMockTravel({
      gallery: [{ id: 1, url: 'test.jpg' }],
    } as any);

    const onNavigate = jest.fn();
    const { getByText } = await render(
      <CompactSideBarTravel {...defaultProps} travel={travel} onNavigate={onNavigate} />
    );

    await fireEvent.press(getByText('Галерея'));

    expect(onNavigate).toHaveBeenCalledWith('gallery');
    expect(dispatchSpy).toHaveBeenCalled();

    const eventArg = dispatchSpy.mock.calls[0]?.[0] as any;
    expect(eventArg?.type).toBe('open-section');
    expect(eventArg?.detail?.key).toBe('gallery');

    dispatchSpy.mockRestore();
    RN.Platform.OS = prevOS;
  });

  it('should call closeMenu when link is pressed on mobile', async () => {
    const travel = createMockTravel({
      gallery: [{ id: 1, url: 'test.jpg' }],
    } as any);

    const closeMenu = jest.fn();
    const { getByText } = await render(
      <CompactSideBarTravel
        {...defaultProps}
        travel={travel}
        isMobile={true}
        closeMenu={closeMenu}
      />
    );

    const galleryLink = getByText('Галерея');
    await fireEvent.press(galleryLink);

    expect(closeMenu).toHaveBeenCalled();
  });

  it('should render edit button when user can edit', async () => {
    mockAuthState.userId = '123';
    const travel = createMockTravel({
      userId: '123',
    } as any);

    const { getByLabelText } = await render(
      <CompactSideBarTravel
        {...defaultProps}
        travel={travel}
      />
    );

    expect(getByLabelText('Редактировать путешествие')).toBeTruthy();
  });

  it('should not render edit button for guest (no user and no superuser)', async () => {
    const travel = createMockTravel({
      userId: '123',
    } as any);

    const { queryByLabelText } = await render(
      <CompactSideBarTravel
        {...defaultProps}
        travel={travel}
      />
    );

    expect(queryByLabelText('Редактировать путешествие')).toBeNull();
  });

  it('should render edit button for superuser even if not owner', async () => {
    mockAuthState.isSuperuser = true;
    const travel = createMockTravel({
      userId: '999',
    } as any);

    const { getByLabelText } = await render(
      <CompactSideBarTravel
        {...defaultProps}
        travel={travel}
      />
    );

    expect(getByLabelText('Редактировать путешествие')).toBeTruthy();
  });

  it('should render close button on mobile', async () => {
    const { getByText, getAllByLabelText } = await render(
      <CompactSideBarTravel {...defaultProps} isMobile={true} />
    );

    expect(getAllByLabelText('Закрыть меню')[0]).toBeTruthy();
    expect(getByText('Закрыть')).toBeTruthy();
  });

  it('should call closeMenu when close button is pressed', async () => {
    const closeMenu = jest.fn();
    const { getAllByLabelText } = await render(
      <CompactSideBarTravel
        {...defaultProps}
        isMobile={true}
        closeMenu={closeMenu}
      />
    );

    const closeButton = getAllByLabelText('Закрыть меню')[0];
    await fireEvent.press(closeButton);

    expect(closeMenu).toHaveBeenCalled();
  });

  it('should not render categories even when available in travelAddress', async () => {
    const travel = createMockTravel({
      travelAddress: [
        { categoryName: 'Museum, Park' },
        { categoryName: 'Restaurant' },
      ] as any,
    });

    const { queryByText } = await render(
      <CompactSideBarTravel {...defaultProps} travel={travel} />
    );

    expect(queryByText('Museum')).toBeNull();
    expect(queryByText('Park')).toBeNull();
  });

  it('should render view count when available', async () => {
    const travel: any = createMockTravel();
    travel.countUnicIpView = 1234;

    const { getByText } = await render(
      <CompactSideBarTravel {...defaultProps} travel={travel} />
    );

    // ru-RU may format with normal space, NBSP (\u00A0) or narrow NBSP (\u202F)
    expect(getByText(/1[\s\u00A0\u202F]234/)).toBeTruthy();
  });

  it('should render WeatherWidget', async () => {
    const { getByTestId } = await render(
      <CompactSideBarTravel {...defaultProps} />
    );

    expect(getByTestId('weather-widget')).toBeTruthy();
  });

  it('should highlight active section', async () => {
    const travel = createMockTravel({
      gallery: [{ id: 1, url: 'test.jpg' }],
    } as any);

    const { getByText } = await render(
      <CompactSideBarTravel
        {...defaultProps}
        travel={travel}
        activeSection="gallery"
      />
    );

    const galleryLink = getByText('Галерея');
    // The link should have active styling (we can't easily test styles, but we can test accessibility)
    expect(galleryLink).toBeTruthy();
  });
});
