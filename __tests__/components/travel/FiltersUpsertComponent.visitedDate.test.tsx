import React, { useState } from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import FiltersUpsertComponent from '@/components/travel/FiltersUpsertComponent';
import { setActiveQueryClient } from '@/api/activeQueryClient';
import { queryKeys } from '@/api/queryKeys';
import { fetchUserTravelStatuses, upsertUserTravelStatus } from '@/api/user';
import { useAuthStore } from '@/stores/authStore';

// setup.ts глобально стабит travelStatusStore — здесь нужен реальный модуль.
jest.unmock('@/stores/travelStatusStore');

jest.mock('@/api/user', () => ({
  ...jest.requireActual('@/api/user'),
  fetchUserTravelStatuses: jest.fn(),
  upsertUserTravelStatus: jest.fn(() => Promise.resolve(null)),
}));
jest.mock('@/context/AuthContext', () => ({
  useAuth: (selector: any) => selector({ userId: '1' }),
}));
jest.mock('@/components/forms/MultiSelectField', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/forms/CheckboxComponent', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/travel/PhotoUploadWithPreview', () => ({ __esModule: true, default: () => null }));

const mockFetch = fetchUserTravelStatuses as jest.Mock;
const serverStatus = (visitedDate: string) => [{
  travel_id: 620,
  status: 'visited',
  planned_date: null,
  visited_date: visitedDate,
  added_at: '2026-12-22T14:28:29Z',
  updated_at: null,
  travel: { id: 620, name: 'Бренна', slug: 'brenna', url: '/travels/brenna', travel_image_thumb_url: '', countryName: 'Польша' },
}];
const filters: any = {
  categories: [], countries: [], transports: [], complexity: [], companions: [], over_nights_stay: [], month: [],
};

const mockUpsert = upsertUserTravelStatus as jest.Mock;
const onFormChange = jest.fn();

const Harness = ({ initialDate = '' }: { initialDate?: string }) => {
  const [form, setForm] = useState<any>({
    id: 620, slug: 'brenna', name: 'Бренна', publish: true, visitedDate: initialDate,
    countries: [], categories: [], transports: [], complexity: [], companions: [], over_nights_stay: [], month: ['3'], year: '2026',
  });
  return (
    <FiltersUpsertComponent
      filters={filters}
      formData={form}
      setFormData={(next) => { onFormChange(next); setForm(next); }}
      onSave={jest.fn()}
      showSaveButton={false}
      showPreviewButton={false}
      showPublishControls={false}
      showCoverImage={false}
      showCountries={false}
      showCategories={false}
    />
  );
};

describe('FiltersUpsertComponent visited date', () => {
  let client: QueryClient;
  const renderEditor = (initialDate?: string) =>
    render(<QueryClientProvider client={client}><Harness initialDate={initialDate} /></QueryClientProvider>);

  beforeEach(() => {
    client = new QueryClient();
    setActiveQueryClient(client);
    useAuthStore.setState({ userId: '1' } as any);
    mockFetch.mockReset();
    mockUpsert.mockClear();
    onFormChange.mockClear();
  });
  afterEach(() => client.clear());

  it('loads the saved date from the server when the cache is empty', async () => {
    mockFetch.mockResolvedValue(serverStatus('2026-03-14'));
    const { findByDisplayValue } = await renderEditor();
    expect(await findByDisplayValue('14.03.2026')).toBeTruthy();
    // Показ даты не меняет форму — иначе сработает автосохранение статьи.
    expect(onFormChange).not.toHaveBeenCalled();
  });

  it('refreshes a date prefilled from a stale cache', async () => {
    client.setQueryData(queryKeys.travelStatus('1'), [{
      id: 620, type: 'travel', title: 'Бренна', url: '/travels/brenna', status: 'visited', visitedDate: '2026-03-01', addedAt: 1,
    }]);
    mockFetch.mockResolvedValue(serverStatus('2026-03-14'));
    const { findByDisplayValue } = await renderEditor();
    expect(await findByDisplayValue('14.03.2026')).toBeTruthy();
  });

  it('does not replace a date already in the form', async () => {
    mockFetch.mockResolvedValue(serverStatus('2026-03-14'));
    const { getByDisplayValue } = await renderEditor('2026-05-02');
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(getByDisplayValue('02.05.2026')).toBeTruthy();
  });

  it('clears the saved date and keeps the visited status', async () => {
    mockFetch.mockResolvedValue(serverStatus('2026-03-14'));
    const { findByDisplayValue, getByTestId } = await renderEditor();
    await findByDisplayValue('14.03.2026');
    const input = getByTestId('travel-visited-date-input');
    await fireEvent.changeText(input, '');
    await fireEvent(input, 'blur');
    await waitFor(() => expect(mockUpsert).toHaveBeenCalledWith('1', expect.objectContaining({
      travel_id: 620, status: 'visited', visited_date: null,
    })));
    expect(getByTestId('travel-visited-date-input').props.value).toBe('');
  });
});
