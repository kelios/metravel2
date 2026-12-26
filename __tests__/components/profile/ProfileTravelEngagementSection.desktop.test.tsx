import { render } from '@testing-library/react-native';

import { ProfileTravelEngagementSummary } from '@/components/profile/ProfileTravelEngagementSection';

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({
    isMobile: false,
    width: 1440,
  }),
}));

describe('ProfileTravelEngagementSummary desktop helpers', () => {
  it('gives «Сохранили» and «Хотят» distinct helper copy (#5456)', async () => {
    const { getByText, queryByText } = await render(
      <ProfileTravelEngagementSummary
        summary={{
          favoritesCount: 4,
          wishlistCount: 2,
          visitedCount: 1,
          plannedCount: 0,
        }}
        travelsCount={12}
      />,
    );

    expect(getByText('Сохранили')).toBeTruthy();
    expect(getByText('Хотят')).toBeTruthy();
    expect(getByText('сохранили маршрут в избранное')).toBeTruthy();
    expect(getByText('отметили статус «Хочу»')).toBeTruthy();
    expect(queryByText('добавили в «Хочу поехать»')).toBeNull();
  });
});
