import { i18n } from '@/i18n';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ProfileTravelEngagementSummary } from '@/components/profile/ProfileTravelEngagementSection';

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({
    isMobile: true,
    width: 390,
  }),
}));

describe('ProfileTravelEngagementSummary mobile layout', () => {
  it.each([
    ['ru', 'Сохранили', 'добавили в избранное', 'Хотят', 'добавили в «Хочу поехать»'],
    ['be', 'Захавалі', 'дадалі ў абранае', 'Хочуць', 'дадалі ў «Хачу паехаць»'],
    ['uk', 'Зберегли', 'додали до обраного', 'Хочуть', 'додали до «Хочу поїхати»'],
    ['pl', 'Zapisano', 'dodano do ulubionych', 'Chcą', 'dodano do „Chcę pojechać”'],
    ['en', 'Saved', 'added to favorites', 'They want', 'added to “I want to go”'],
  ])('distinguishes author saves from wishlist marks in %s', async (locale, saved, savedHint, wish, wishHint) => {
    await act(async () => { await i18n.changeLanguage(locale); });
    const view = await render(
      <ProfileTravelEngagementSummary
        summary={{
          favoritesCount: 4,
          wishlistCount: 0,
          visitedCount: 0,
          plannedCount: 0,
        }}
        travelsCount={289}
      />,
    );

    try {
      expect(within(view.getByLabelText(`${saved}: 4`)).getByText(savedHint)).toBeTruthy();
      expect(within(view.getByLabelText(`${wish}: 0`)).getByText(wishHint)).toBeTruthy();
    } finally {
      await view.unmount();
      await act(async () => { await i18n.changeLanguage('ru'); });
    }
  });

  it('keeps the icon and value in one clickable row', async () => {
    const onMetricPress = jest.fn();
    const { getByLabelText, getByTestId } = await render(
      <ProfileTravelEngagementSummary
        summary={{
          favoritesCount: 4,
          wishlistCount: 0,
          visitedCount: 0,
          plannedCount: 0,
        }}
        travelsCount={289}
        onMetricPress={onMetricPress}
      />,
    );

    const primaryRow = getByTestId('profile-engagement-metric-primary-favoritesCount');
    expect(StyleSheet.flatten(primaryRow.props.style)).toEqual(
      expect.objectContaining({ flexDirection: 'row', alignItems: 'center' }),
    );

    await fireEvent.press(getByLabelText('Сохранили: 4'));
    expect(onMetricPress).toHaveBeenCalledWith('favoritesCount');
  });
});
