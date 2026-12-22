import React from 'react';
import { act, render } from '@testing-library/react-native';
import { i18n } from '@/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { FavoritesProvider } from '@/context/FavoritesProvider';
import TravelListItem from '@/components/listTravel/TravelListItem';
import type { Travel } from '@/types/types';

// Не тестируем избранное здесь, поэтому подменяем FavoriteButton
jest.mock('@/components/travel/FavoriteButton', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '',
  useLocalSearchParams: () => ({}),
}));

const baseTravel: Travel = {
  id: 1,
  name: 'Test travel',
  slug: 'test-travel',
  travel_image_thumb_url: '',
  url: '',
  userName: 'Author',
  userIds: '42',
  countryName: '',
  countUnicIpView: '0',
  gallery: [],
  travelAddress: [],
  year: '',
  monthName: '',
  number_days: 0,
  companions: [],
  countryCode: '',
} as any;

const createTestClient = () => new QueryClient({
  defaultOptions: {
    queries: { retry: false },
  },
});

const renderItem = async (props: Partial<React.ComponentProps<typeof TravelListItem>> = {}) => {
  const queryClient = createTestClient();
  return await render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <FavoritesProvider>
          <TravelListItem
            travel={baseTravel}
            currentUserId={null}
            isSuperuser={false}
            isMetravel={false}
            isMobile={false}
            {...props}
          />
        </FavoritesProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

describe('TravelListItem permissions', () => {
  it.each(['ru', 'be', 'uk', 'pl', 'en'])('shows human-readable draft title and contextual actions in %s', async locale => {
    await act(async () => { await i18n.changeLanguage(locale); });
    try {
      const sentinel = '__draft_placeholder__name__-fixture';
      const deletion = jest.fn();
      const screen = await renderItem({ travel: { ...baseTravel, id: 21, slug: 'fixture-draft', name: sentinel, publication_status: 'draft' },
        currentUserId: '42', onDeletePress: deletion, nameCardActions: true });
      const title = i18n.t('travel:common.untitled');
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.queryByText(sentinel)).toBeNull();
      expect(screen.getByText(i18n.t('travel:components.travel.TravelWizardStepBasic.zapolnite_nazvanie_dcc2bb40'))).toBeTruthy();
      expect(screen.getByRole('button', { name: `${i18n.t('common:action.delete')}: ${title} (#21)` })).toBeTruthy();
      expect(screen.getByRole('button', { name: `${i18n.t('travel:components.listTravel.TravelListItem.redaktirovat_2e33442a')}: ${title} (#21)` })).toBeTruthy();
      expect(deletion).not.toHaveBeenCalled();
      await screen.unmount();
    } finally { await act(async () => { await i18n.changeLanguage('ru'); }); }
  });

  it('retains a normal draft title, and names its actions without performing deletion', async () => {
    const deletion = jest.fn();
    const screen = await renderItem({ travel: { ...baseTravel, name: 'Named fixture', publication_status: 'draft' }, currentUserId: '42', onDeletePress: deletion, nameCardActions: true });
    expect(screen.getByText('Named fixture')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Удалить: Named fixture' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Редактировать: Named fixture' })).toBeTruthy();
    expect(deletion).not.toHaveBeenCalled();
  });

  it('does not show edit/delete buttons for guest (no currentUserId)', async () => {
    const { queryByLabelText } = await renderItem({ currentUserId: null, isSuperuser: false });

    expect(queryByLabelText('Редактировать')).toBeNull();
    expect(queryByLabelText('Удалить')).toBeNull();
  });

  it('shows edit/delete buttons for owner user', async () => {
    const { getByLabelText } = await renderItem({
      currentUserId: '42',
      isSuperuser: false,
      onDeletePress: jest.fn(),
    });

    expect(getByLabelText('Редактировать')).toBeTruthy();
    expect(getByLabelText('Удалить')).toBeTruthy();
  });

  it('shows edit/delete buttons when userIds is comma-separated and contains current user', async () => {
    const travel: Travel = { ...baseTravel, userIds: '7, 42, 100' } as any;
    const { getByLabelText } = await renderItem({
      travel,
      currentUserId: '42',
      isSuperuser: false,
      isMetravel: false,
      onDeletePress: jest.fn(),
    });

    expect(getByLabelText('Редактировать')).toBeTruthy();
    expect(getByLabelText('Удалить')).toBeTruthy();
  });

  it('does not show edit/delete buttons on metravel page when owner fields are missing', async () => {
    const travel: Travel = { ...baseTravel, userIds: '' } as any;
    const { queryByLabelText } = await renderItem({
      travel,
      currentUserId: '42',
      isSuperuser: false,
      isMetravel: true,
    });

    expect(queryByLabelText('Редактировать')).toBeNull();
    expect(queryByLabelText('Удалить')).toBeNull();
  });

  it('shows edit/delete buttons for superuser regardless of owner', async () => {
    const travel: Travel = { ...baseTravel, userIds: '100' } as any;
    const { getByLabelText } = await renderItem({
      travel,
      currentUserId: '42',
      isSuperuser: true,
      onDeletePress: jest.fn(),
    });

    expect(getByLabelText('Редактировать')).toBeTruthy();
    expect(getByLabelText('Удалить')).toBeTruthy();
  });

  it('hides delete button (keeps edit) when onDeletePress is not provided', async () => {
    const { getByLabelText, queryByLabelText, queryByTestId } = await renderItem({
      currentUserId: '42',
      isSuperuser: false,
      onDeletePress: undefined,
    });

    expect(getByLabelText('Редактировать')).toBeTruthy();
    expect(queryByLabelText('Удалить')).toBeNull();
    expect(queryByTestId('delete-button')).toBeNull();
  });

  it('hides delete button for superuser when onDeletePress is not provided', async () => {
    const travel: Travel = { ...baseTravel, userIds: '100' } as any;
    const { getByLabelText, queryByTestId } = await renderItem({
      travel,
      currentUserId: '42',
      isSuperuser: true,
      onDeletePress: undefined,
    });

    expect(getByLabelText('Редактировать')).toBeTruthy();
    expect(queryByTestId('delete-button')).toBeNull();
  });
});
