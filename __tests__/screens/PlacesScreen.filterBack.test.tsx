/**
 * #5433: у «Мест» тот же дефект — открытые фильтры на узком экране закрывает «Назад».
 */
import { BackHandler, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

import { createQueryWrapper } from '../helpers/testQueryClient';
import PlacesScreen from '@/screens/tabs/PlacesScreen';
import { fetchPlacesCatalog } from '@/api/places';
import type { PlacesCatalogPage } from '@/utils/placesCatalog';

const mockRouter = {
    canGoBack: jest.fn(() => true),
    back: jest.fn(),
    replace: jest.fn(),
    push: jest.fn(),
    setParams: jest.fn(),
};
let mockWidth = 400;

jest.mock('expo-router', () => ({
    Link: require('../helpers/expoRouterMock').mockExpoRouterLink,
    useLocalSearchParams: () => ({}),
    useRouter: () => mockRouter,
    usePathname: () => '/places',
    useIsFocused: () => true,
    useFocusEffect: (effect: () => undefined | (() => void)) => {
        const ReactLib = require('react');
        ReactLib.useEffect(() => effect(), [effect]);
    },
}));
jest.mock('@/hooks/useResponsive', () => ({
    useResponsiveWidth: () => mockWidth,
    useResponsive: () => ({ width: mockWidth, isPhone: mockWidth < 760, isLargePhone: false }),
}));
jest.mock('@/api/places', () => ({
    fetchPlacesCatalogCategoryGroups: jest.fn(async () => ({})),
    fetchPlacesCatalog: jest.fn(),
}));
jest.mock('@/components/seo/LazyInstantSEO', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/common/ContributionBanner', () => ({ __esModule: true, default: () => null }));
jest.mock('@/utils/externalLinks', () => ({ openExternalUrlInNewTab: jest.fn() }));
jest.mock('@/ui/paper', () => {
    const { View, Text, Pressable } = require('react-native');
    const Menu = ({ children, anchor }: { children?: React.ReactNode; anchor?: React.ReactNode }) => (
        <View>{anchor}{children}</View>
    );
    Menu.Item = ({ title, onPress }: { title: string; onPress?: () => void }) => (
        <Pressable accessibilityRole="button" onPress={onPress}><Text>{title}</Text></Pressable>
    );
    return { Menu };
});

const catalogPage: PlacesCatalogPage = { count: 0, places: [], categoryFacets: [], countryFacets: [] };

describe('places filter panel Android back (#5433)', () => {
    const originalPlatform = Platform.OS;
    let handler: (() => boolean) | undefined;

    beforeEach(() => {
        (Platform as { OS: string }).OS = 'android';
        mockWidth = 400;
        mockRouter.canGoBack.mockReturnValue(true);
        mockRouter.back.mockClear();
        handler = undefined;
        (fetchPlacesCatalog as jest.Mock).mockResolvedValue(catalogPage);
        jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, callback) => {
            handler = callback;
            return { remove: jest.fn() };
        });
    });

    afterEach(() => {
        (Platform as { OS: string }).OS = originalPlatform;
        jest.restoreAllMocks();
    });

    it('closes the compact filter panel and then follows the previous back navigation', async () => {
        const screen = await render(<PlacesScreen />, { wrapper: createQueryWrapper().Wrapper });
        expect(screen.queryByTestId('places-sidebar')).toBeNull();

        await fireEvent.press(screen.getByTestId('places-filters-button'));
        expect(screen.getByTestId('places-sidebar')).toBeTruthy();

        let consumed = false;
        await act(() => { consumed = Boolean(handler?.()); });
        expect(consumed).toBe(true);
        expect(screen.queryByTestId('places-sidebar')).toBeNull();
        expect(mockRouter.back).not.toHaveBeenCalled();

        await act(() => { consumed = Boolean(handler?.()); });
        expect(consumed).toBe(true);
        expect(mockRouter.back).toHaveBeenCalledTimes(1);
    });

    it('does not treat the always-visible wide sidebar as a dismissible panel', async () => {
        mockWidth = 1200;
        const screen = await render(<PlacesScreen />, { wrapper: createQueryWrapper().Wrapper });
        expect(screen.getByTestId('places-sidebar')).toBeTruthy();

        expect(handler?.()).toBe(true);
        expect(screen.getByTestId('places-sidebar')).toBeTruthy();
        expect(mockRouter.back).toHaveBeenCalledTimes(1);
    });
});
