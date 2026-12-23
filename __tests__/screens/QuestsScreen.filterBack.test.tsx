/**
 * #5433: системная «Назад» закрывает панель фильтров квестов и не уводит с экрана.
 * Закрытая панель событие не съедает — остаётся прежний переход хука.
 */
import { BackHandler, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { ComponentProps } from 'react';

import type QuestsContentPanel from '@/screens/tabs/QuestsContentPanel';

type ContentProps = ComponentProps<typeof QuestsContentPanel>;
const mockRouter = { canGoBack: jest.fn(() => true), back: jest.fn(), replace: jest.fn(), push: jest.fn() };
const mockFocus = { focused: true };

jest.mock('expo-router', () => ({
    useLocalSearchParams: () => ({}),
    useIsFocused: () => mockFocus.focused,
    usePathname: () => '/quests',
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => undefined | (() => void)) => {
        const ReactLib = require('react');
        const focused = mockFocus.focused;
        ReactLib.useEffect(() => {
            if (!focused) return undefined;
            return effect();
        }, [effect, focused]);
    },
}));
jest.mock('@expo/vector-icons/Feather', () => 'Feather');
jest.mock('@/components/seo/LazyInstantSEO', () => () => null);
jest.mock('@/hooks/useQuestReturnVisit', () => ({ useQuestReturnVisit: () => {} }));
jest.mock('@/hooks/useQuestReviewPrompt', () => ({
    useQuestReviewPrompt: () => ({ prompt: null, dismiss: () => {} }),
}));
jest.mock('@/hooks/useQuestsApi', () => ({
    useQuestsList: () => ({ quests: [], loading: false, failed: false }),
}));
jest.mock('@/hooks/useResponsive', () => ({
    useResponsive: () => ({ isMobile: true, width: 390 }),
    useBreakpoints: () => ({ isMobile: true, width: 390 }),
    useResponsiveWidth: () => 390,
}));
jest.mock('@/screens/tabs/QuestsContentPanel', () => (props: ContentProps) => {
    const { Pressable } = require('react-native');
    return <Pressable testID="open-quest-filters" onPress={props.onOpenFilterDrawer} />;
});

import QuestsScreen from '@/screens/tabs/QuestsScreen';

describe('quest filter drawer Android back (#5433)', () => {
    const originalPlatform = Platform.OS;
    let handler: (() => boolean) | undefined;
    const remove = jest.fn();

    beforeEach(() => {
        (Platform as { OS: string }).OS = 'android';
        mockFocus.focused = true;
        mockRouter.canGoBack.mockReturnValue(true);
        mockRouter.back.mockClear();
        handler = undefined;
        remove.mockClear();
        jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, callback) => {
            handler = callback;
            return { remove };
        });
    });

    afterEach(() => {
        (Platform as { OS: string }).OS = originalPlatform;
        jest.restoreAllMocks();
    });

    it('closes an open filter drawer and keeps navigation when the drawer is closed', async () => {
        const screen = await render(<QuestsScreen />);
        expect(handler).toEqual(expect.any(Function));
        expect(screen.queryByTestId('quests-mobile-sidebar')).toBeNull();

        await fireEvent.press(screen.getByTestId('open-quest-filters'));
        expect(screen.getByTestId('quests-mobile-sidebar')).toBeTruthy();

        let consumed = false;
        await act(() => { consumed = Boolean(handler?.()); });
        expect(consumed).toBe(true);
        expect(screen.queryByTestId('quests-mobile-sidebar')).toBeNull();
        expect(mockRouter.back).not.toHaveBeenCalled();

        await act(() => { consumed = Boolean(handler?.()); });
        expect(consumed).toBe(true);
        expect(mockRouter.back).toHaveBeenCalledTimes(1);
    });

    it('does not listen while the quest screen is not focused', async () => {
        mockFocus.focused = false;
        await render(<QuestsScreen />);
        expect(handler).toBeUndefined();
        expect(mockRouter.back).not.toHaveBeenCalled();
    });
});
