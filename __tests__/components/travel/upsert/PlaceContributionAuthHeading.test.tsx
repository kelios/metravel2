import { render } from '@testing-library/react-native';
import UpsertTravelView from '@/components/travel/upsert/UpsertTravelView';
import type { UpsertTravelController } from '@/components/travel/upsert/useUpsertTravelController';
import { i18n } from '@/i18n';
import { DESIGN_TOKENS } from '@/constants/designSystem';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/hooks/useTravelPreview', () => ({ useTravelPreview: () => ({}) }));
jest.mock('@/utils/placeContributionAnalytics', () => ({ trackPlaceContribution: jest.fn() }));
jest.mock('@/utils/growthFunnelAnalytics', () => ({ trackContentCreateAuthGateViewed: jest.fn() }));

const baseController = {
  colors: DESIGN_TOKENS.colors,
  wizard: {},
  autosave: { isOnline: true },
  isNew: true,
  isAuthenticated: false,
  publicationMode: 'note',
} as unknown as UpsertTravelController;

describe('place contribution guest gate', () => {
  beforeEach(async () => { await i18n.changeLanguage('pl'); });
  afterEach(async () => { await i18n.changeLanguage('ru'); });

  it('exposes an orienting level-one heading and keeps both actions', async () => {
    const { getByRole, getByText, queryByTestId } = await render(<UpsertTravelView controller={{
      ...baseController,
      placeRequestContext: { requestId: '89b3aaf4-7590-5e29-af5a-ecb918dd96f1', source: 'author_page',
        place: { name: 'Pałac Bułhaków w Żyliczach' } as NonNullable<NonNullable<UpsertTravelController['placeRequestContext']>['place']>,
      },
    }} />);
    expect(getByRole('header', { name: 'Zaloguj się, aby opowiedzieć o podróży' }).props['aria-level']).toBe(1);
    expect(getByRole('button', { name: 'Zaloguj się i wróć do tworzenia wycieczki' })).toBeTruthy();
    expect(getByRole('button', { name: 'Zarejestruj się i wróć do tworzenia wycieczki' })).toBeTruthy();
    expect(getByText('Po zalogowaniu otworzy się edytor wpisu o miejscu „Pałac Bułhaków w Żyliczach”.')).toBeTruthy();
    expect(queryByTestId('travel-upsert.root')).toBeNull();
  });

  it('leaves the regular guest creation gate unchanged', async () => {
    const { getByText, queryByRole } = await render(<UpsertTravelView controller={baseController} />);
    expect(getByText('Zaloguj się na swoje konto')).toBeTruthy();
    expect(queryByRole('header')).toBeNull();
  });
});
