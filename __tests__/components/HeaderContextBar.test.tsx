import React from 'react';
import { render, fireEvent, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePathname, useRouter } from 'expo-router';
import HeaderContextBar from '@/components/layout/HeaderContextBar';
import { i18n } from '@/i18n';
import { Platform } from 'react-native';

jest.mock('@/stores/mapPanelStore', () => {
  const actual = jest.requireActual('@/stores/mapPanelStore');
  return {
    ...actual,
    useMapPanelStore: jest.fn(),
  };
});

jest.mock('@/hooks/useBreadcrumbModel', () => ({
  useBreadcrumbModel: jest.fn(),
}));

jest.mock('expo-router', () => ({
  usePathname: jest.fn(),
  useRouter: jest.fn(),
}));

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () =>
    (global as any).__mockResponsive ?? {
      width: 1400,
      height: 900,
      isSmallPhone: false,
      isPhone: false,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: true,
      isMobile: false,
      isPortrait: false,
      isLandscape: true,
      orientation: 'landscape',
      breakpoints: {},
      isAtLeast: () => true,
      isAtMost: () => false,
      isBetween: () => false,
    },
}));

jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  return {
    ...RN,
    useWindowDimensions: jest.fn(() => ({ width: 1024, height: 768 })),
  };
});

describe('HeaderContextBar', () => {
  const mockPush = jest.fn();
  const mockBack = jest.fn();
  const mockReplace = jest.fn();
  const mockCanGoBack = jest.fn();
  const mockRequestToggleMapPanel = jest.fn();

  const { useBreadcrumbModel } = jest.requireMock('@/hooks/useBreadcrumbModel') as {
    useBreadcrumbModel: jest.Mock;
  };

  const renderWithClient = async (ui: React.ReactElement) => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    });
    return await render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockCanGoBack.mockReturnValue(false);
    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      back: mockBack,
      replace: mockReplace,
      canGoBack: mockCanGoBack,
    });

    const { useMapPanelStore } = jest.requireMock('@/stores/mapPanelStore') as {
      useMapPanelStore: jest.Mock;
    };
    useMapPanelStore.mockImplementation((selector: any) =>
      selector({ openNonce: 0, toggleNonce: 0, requestToggle: mockRequestToggleMapPanel, requestOpen: jest.fn() })
    );

    (global as any).__mockResponsive = {
      width: 1400,
      height: 900,
      isSmallPhone: false,
      isPhone: false,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: true,
      isMobile: false,
      isPortrait: false,
      isLandscape: true,
      orientation: 'landscape',
      breakpoints: {},
      isAtLeast: () => true,
      isAtMost: () => false,
      isBetween: () => false,
    };

    useBreadcrumbModel.mockReturnValue({
      showBreadcrumbs: false,
      pageContextTitle: 'Путешествия',
      currentTitle: 'Путешествия',
      backToPath: null,
      items: [],
    });
  });

  it.each([
    ['/contact', 'Kontakty'],
    ['/login', 'Zaloguj się'],
  ])('#4012: names the visible and accessible Polish home breadcrumb on %s', async (path, label) => {
    await i18n.changeLanguage('pl');
    try {
      (usePathname as jest.Mock).mockReturnValue(path);
      useBreadcrumbModel.mockReturnValue({
        showBreadcrumbs: true,
        pageContextTitle: 'Strona główna',
        currentTitle: label,
        backToPath: '/',
        items: [{ path, label }],
      });

      const { getByRole, queryByText } = await renderWithClient(<HeaderContextBar />);
      const homeCrumb = getByRole('button', { name: 'Strona główna' });

      expect(within(homeCrumb).getByText('Strona główna')).toBeTruthy();
      expect(queryByText('Dom')).toBeNull();
      await fireEvent.press(homeCrumb);
      expect(mockPush).toHaveBeenCalledWith('/');
    } finally {
      await i18n.changeLanguage('ru');
    }
  });

  it('#4148: renders the grammatical Polish quest breadcrumb as a working control', async () => {
    await i18n.changeLanguage('pl');
    try {
      (usePathname as jest.Mock).mockReturnValue('/quests/krakow');
      useBreadcrumbModel.mockReturnValue({
        showBreadcrumbs: true,
        pageContextTitle: 'Questy',
        currentTitle: 'Kraków',
        backToPath: '/quests',
        items: [
          { path: '/quests', label: 'Questy', navigationAccessibilityLabel: 'Przejdź do listy questów' },
          { path: '/quests/krakow', label: 'Kraków' },
        ],
      });
      const { getByRole, queryByRole } = await renderWithClient(<HeaderContextBar />);
      const crumb = getByRole('button', { name: 'Przejdź do listy questów' });
      expect(within(crumb).getByText('Questy')).toBeTruthy();
      expect(queryByRole('button', { name: 'Przejdź do Questy' })).toBeNull();
      await fireEvent.press(crumb);
      expect(mockPush).toHaveBeenCalledWith('/quests');
    } finally {
      await i18n.changeLanguage('ru');
    }
  });

  it('should hide context bar on desktop home (page name already in nav)', async () => {
    (usePathname as jest.Mock).mockReturnValue('/');
    const { queryByText, queryByTestId } = await renderWithClient(<HeaderContextBar />);
    expect(queryByText('Путешествия')).toBeNull();
    expect(queryByTestId('header-context-bar')).toBeNull();
  });

  it('should hide context bar on desktop top-level routes (page name already in nav)', async () => {
    (usePathname as jest.Mock).mockReturnValue('/map');

    useBreadcrumbModel.mockReturnValue({
      showBreadcrumbs: false,
      pageContextTitle: 'Карта',
      currentTitle: 'Карта',
      backToPath: null,
      items: [],
    });

    const { queryByText, queryByTestId } = await renderWithClient(<HeaderContextBar />);
    expect(queryByText('Карта')).toBeNull();
    expect(queryByTestId('header-context-bar')).toBeNull();
  });

  it('should render breadcrumb chain on nested routes and navigate on click', async () => {
    (usePathname as jest.Mock).mockReturnValue('/contact');

    useBreadcrumbModel.mockReturnValue({
      showBreadcrumbs: true,
      pageContextTitle: 'Путешествия',
      currentTitle: 'Mock Travel',
      backToPath: null,
      items: [{ path: '/contact', label: 'Mock Travel' }],
    });

    const { getByText } = await renderWithClient(<HeaderContextBar />);

    const homeCrumb = getByText('Главная');
    expect(homeCrumb).toBeTruthy();
    expect(getByText('Mock Travel')).toBeTruthy();

    await fireEvent.press(homeCrumb);
    expect(mockPush).toHaveBeenCalledWith('/');
  });

  it.each([390, 1024, 1440])('article header exposes no competing breadcrumb navigation at %ipx', async width => {
    const previousOS = Platform.OS;
    (Platform.OS as any) = 'web';
    try {
      (usePathname as jest.Mock).mockReturnValue('/travels/test-slug');
      (global as any).__mockResponsive = {
        ...(global as any).__mockResponsive, width,
        isPhone: width === 390, isMobile: width < 1280,
      };
      useBreadcrumbModel.mockReturnValue({
        showBreadcrumbs: true, structuredDataOwnedByScreen: true,
        pageContextTitle: 'Маршруты', currentTitle: 'Mock Travel',
        backToPath: '/search?countries=160',
        items: [{ path: '/search', label: 'Маршруты' }, { path: '/travels/test-slug', label: 'Mock Travel' }],
      });
      const { getByRole, queryByRole, queryByTestId, queryByLabelText } = await renderWithClient(<HeaderContextBar />);
      expect(queryByRole('navigation')).toBeNull();
      expect(queryByLabelText('Перейти на Главную')).toBeNull();
      expect(Boolean(queryByTestId('mobile-sections-open'))).toBe(width === 390);
      if (width === 1440) {
        expect(queryByTestId('header-context-bar')).toBeNull();
        return;
      }
      const back = getByRole('button', { name: 'Назад' });
      await fireEvent.press(back);
      expect(mockReplace).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith('/search?countries=160');
      mockCanGoBack.mockReturnValue(true);
      await fireEvent.press(back);
      expect(mockBack).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledTimes(1);
    } finally {
      (Platform.OS as any) = previousOS;
    }
  });

  it('should not render the map panel open button on mobile /map (#228 — duplicate of bottom list entry)', async () => {
    (usePathname as jest.Mock).mockReturnValue('/map');
    (global as any).__mockResponsive = {
      width: 390,
      height: 844,
      isSmallPhone: false,
      isPhone: true,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
      isLandscape: false,
      orientation: 'portrait',
      breakpoints: {},
      isAtLeast: () => false,
      isAtMost: () => true,
      isBetween: () => false,
    };

    useBreadcrumbModel.mockReturnValue({
      showBreadcrumbs: false,
      pageContextTitle: 'Карта',
      currentTitle: 'Карта',
      backToPath: null,
      items: [],
    });

    const { queryByTestId } = await renderWithClient(<HeaderContextBar />);
    // #228 — entry into the "places nearby" list lives only on the bottom
    // "Списком · N" button now; the header no longer duplicates it.
    expect(queryByTestId('map-panel-open')).toBeNull();
    expect(queryByTestId('mobile-sections-open')).toBeNull();
    expect(mockRequestToggleMapPanel).not.toHaveBeenCalled();
  });

  it('renders a compact clickable breadcrumb trail for the mobile travel wizard', async () => {
    (usePathname as jest.Mock).mockReturnValue('/travel/42');
    (global as any).__mockResponsive = {
      width: 390,
      height: 844,
      isSmallPhone: false,
      isPhone: true,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
      isLandscape: false,
      orientation: 'portrait',
      breakpoints: {},
      isAtLeast: () => false,
      isAtMost: () => true,
      isBetween: () => false,
    };

    useBreadcrumbModel.mockReturnValue({
      showBreadcrumbs: true,
      pageContextTitle: 'Мои путешествия',
      currentTitle: 'Редактировать путешествие',
      backToPath: '/metravel',
      items: [
        { path: '/metravel', label: 'Мои путешествия' },
        { path: '/travel/42', label: 'Редактировать путешествие' },
      ],
    });

    const { getByTestId, getByText } = await renderWithClient(<HeaderContextBar />);

    expect(getByTestId('travel-upsert-breadcrumbs')).toBeTruthy();
    expect(getByText('Редактировать путешествие')).toBeTruthy();

    await fireEvent.press(getByText('Мои путешествия'));
    expect(mockPush).toHaveBeenCalledWith('/metravel');
  });

  it('should not render sections menu button on mobile non-travel pages', async () => {
    (usePathname as jest.Mock).mockReturnValue('/');
    (global as any).__mockResponsive = {
      width: 390,
      height: 844,
      isSmallPhone: false,
      isPhone: true,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
      isLandscape: false,
      orientation: 'portrait',
      breakpoints: {},
      isAtLeast: () => false,
      isAtMost: () => true,
      isBetween: () => false,
    };

    useBreadcrumbModel.mockReturnValue({
      showBreadcrumbs: false,
      pageContextTitle: 'Путешествия',
      currentTitle: 'Путешествия',
      backToPath: null,
      items: [],
    });

    const { queryByTestId } = await renderWithClient(<HeaderContextBar />);
    expect(queryByTestId('map-panel-open')).toBeNull();
    expect(queryByTestId('mobile-sections-open')).toBeNull();
  });

  it('should render sections menu button on mobile travel details pages', async () => {
    (usePathname as jest.Mock).mockReturnValue('/travels/test-slug');
    (global as any).__mockResponsive = {
      width: 390,
      height: 844,
      isSmallPhone: false,
      isPhone: true,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
      isLandscape: false,
      orientation: 'portrait',
      breakpoints: {},
      isAtLeast: () => false,
      isAtMost: () => true,
      isBetween: () => false,
    };

    useBreadcrumbModel.mockReturnValue({
      showBreadcrumbs: false,
      pageContextTitle: 'Mock Travel',
      currentTitle: 'Mock Travel',
      backToPath: null,
      items: [],
    });

    const { getByTestId } = await renderWithClient(<HeaderContextBar />);
    expect(getByTestId('mobile-sections-open')).toBeTruthy();
  });

  it('should fall back to home on mobile back press when there is no history and no backToPath', async () => {
    (usePathname as jest.Mock).mockReturnValue('/map');
    (global as any).__mockResponsive = {
      width: 390,
      height: 844,
      isSmallPhone: false,
      isPhone: true,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
      isLandscape: false,
      orientation: 'portrait',
      breakpoints: {},
      isAtLeast: () => false,
      isAtMost: () => true,
      isBetween: () => false,
    };

    useBreadcrumbModel.mockReturnValue({
      showBreadcrumbs: false,
      pageContextTitle: 'Карта',
      currentTitle: 'Карта',
      backToPath: null,
      items: [],
    });

    const { getByLabelText } = await renderWithClient(<HeaderContextBar />);

    await fireEvent.press(getByLabelText('Назад'));

    expect(mockCanGoBack).toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/');
  });
});
