import { fireEvent, render, screen } from '@testing-library/react-native';
import { View } from 'react-native';

import QuestsSortChips from '@/screens/tabs/QuestsSortChips';
import type { QuestSortOrder } from '@/screens/tabs/questsShared';

jest.mock('@expo/vector-icons/Feather', () => ({ name }: { name: string }) => {
    const { View: IconStub } = jest.requireActual('react-native');
    return <IconStub testID={`sort-icon-${name}`} />;
});

it('keeps toggle names and touch areas stable while changing the visible icon and pressed state', async () => {
    const onSelectSortOrder = jest.fn();
    const chipRow = (activeSortOrder: QuestSortOrder) => (
        <View>
            <QuestsSortChips styles={{ mobileChipHit: { minHeight: 44 } }} colors={{ primary: '#000', textOnPrimary: '#fff' }}
                availableSortOrders={['popular', 'rating']} activeSortOrder={activeSortOrder} onSelectSortOrder={onSelectSortOrder} touchTarget />
        </View>
    );
    const { rerender } = await render(chipRow('default'));
    const popular = () => screen.getByRole('button', { name: 'Популярные' });
    const rating = () => screen.getByTestId('quests-sort-rating');

    expect(popular()).toHaveStyle({ minHeight: 44 });
    expect(popular().props['aria-pressed']).toBe(false);
    expect(screen.getByTestId('sort-icon-trending-up')).toBeOnTheScreen();
    await fireEvent.press(popular());
    expect(onSelectSortOrder).toHaveBeenLastCalledWith('popular');

    await rerender(chipRow('popular'));
    expect(popular().props['aria-pressed']).toBe(true);
    expect(rating().props['aria-pressed']).toBe(false);
    expect(screen.getByTestId('sort-icon-check')).toBeOnTheScreen();
    expect(screen.queryByTestId('sort-icon-trending-up')).toBeNull();
    await fireEvent.press(popular());
    expect(onSelectSortOrder).toHaveBeenLastCalledWith('popular');

    await rerender(chipRow('rating'));
    expect(popular().props['aria-pressed']).toBe(false);
    expect(rating().props['aria-pressed']).toBe(true);
    expect(screen.queryByTestId('sort-icon-star')).toBeNull();
});
