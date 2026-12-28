import { act, renderHook, waitFor } from '@testing-library/react-native';
import { fetchTravel } from '@/api/travelsApi';
import { saveFormData } from '@/api/misc';
import { useTravelFormData } from '@/hooks/useTravelFormData';
import { useUpsertTravelController } from '@/components/travel/upsert/useUpsertTravelController';
import type { Travel, TravelFormData } from '@/types/types';

let mockRoute: { id?: string } = {};
let mockOwner = '42';
const mockSetParams = jest.fn();
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockRoute,
  useRouter: () => ({ setParams: mockSetParams }),
}));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ userId: mockOwner, authReady: true, isAuthenticated: true, isSuperuser: true }),
}));
jest.mock('@/api/travelsApi', () => ({ fetchTravel: jest.fn() }));
jest.mock('@/api/misc', () => ({ saveFormData: jest.fn(), uploadImage: jest.fn(), saveTravelContent: jest.fn() }));
jest.mock('@/components/travel/upsert/EditorSession', () => ({ useEndEditorSession: () => jest.fn() }));
jest.mock('@/hooks/useTravelWizard', () => ({
  useTravelWizard: () => ({ currentStep: 1, totalSteps: 6, stepConfig: [] }),
}));
jest.mock('@/hooks/useTravelFilters', () => ({
  useTravelFilters: () => ({ filters: { countries: [] }, isLoading: false }),
}));
jest.mock('@/hooks/useDraftRecovery', () => ({
  // The controller must re-check the live owner proof even before a re-render
  // disables draft recovery during retryLoad.
  useDraftRecovery: () => ({
    isCurrent: () => true,
    storageError: new Error('quota'),
    saveDraft: jest.fn(), clearDraft: jest.fn(), flushDraft: jest.fn(),
  }),
}));

const created = { travelId: '999', isNew: false };
const initial = {
  travelId: null as string | null, isNew: true, userId: '42',
  isAuthenticated: true, isSuperAdmin: true, authReady: true, creationContextKey: 'entry-A',
};
const foreign = { id: 999, userIds: '73', name: 'Foreign trip' } as Travel;
const edit = (value: TravelFormData) => ({ ...value, name: 'Own trip', description: '<p>My trip</p>' });

beforeEach(() => {
  jest.clearAllMocks();
  mockRoute = {};
  mockOwner = '42';
  jest.mocked(saveFormData).mockImplementation(async data => ({ ...data, id: '999' }));
  jest.mocked(fetchTravel).mockResolvedValue(foreign);
});

it.each(['manual', 'autosave'])('keeps owner-only draft tools after the first %s save and URL sync', async method => {
  const { result, rerender } = await renderHook(() => useUpsertTravelController());
  await waitFor(() => expect(result.current.isInitialLoading).toBe(false));
  await act(() => result.current.setFormData(edit));
  await act(async () => {
    if (method === 'manual') await result.current.handleManualSave();
    else await result.current.autosave.saveNow();
  });
  expect(mockSetParams).toHaveBeenCalledWith({ id: '999' });
  mockRoute = { id: created.travelId };
  await rerender(undefined);
  expect(fetchTravel).not.toHaveBeenCalled();
  expect(result.current.travelDataOld).toBeNull();
  expect(result.current.moderationFeedbackContextKey).toBeNull();
  const file = result.current.draftRecovery;
  expect(file.exportText()).toContain('Own trip');
  await act(() => result.current.setFormData(data => ({ ...data, year: '2019' })));
  await act(() => file.applyText({ name: 'Restored trip' }));
  expect(result.current.formData).toMatchObject({ name: 'Restored trip', year: '2019' });

  await act(async () => {
    const loading = result.current.retryLoad();
    expect(file.exportText()).toBeNull();
    file.applyText({ name: 'Stale' });
    await loading;
  });
  expect(result.current.travelDataOld?.userIds).toBe('73');
  expect(result.current.draftRecovery.exportText()).toBeNull();
  await act(() => result.current.draftRecovery.applyText({ name: 'Denied' }));
  expect(result.current.formData.name).toBe('Foreign trip');
});

it('does not trust an ID assigned through setFormData', async () => {
  const { result, rerender } = await renderHook((props: typeof initial) => useTravelFormData(props), { initialProps: initial });
  await act(() => result.current.setFormData(data => ({ ...edit(data), id: '999' })));
  await rerender({ ...initial, ...created });
  expect(fetchTravel).toHaveBeenCalledWith(999);
  expect(result.current.isOwnCreation('42', 999)).toBe(false);
});

it('revokes an existing proof on owner change and after returning to that owner', async () => {
  const { result, rerender } = await renderHook((props: typeof initial) => useTravelFormData(props), { initialProps: initial });
  await act(() => result.current.setFormData(edit));
  await act(async () => { await result.current.handleManualSave(); });
  await rerender({ ...initial, ...created });
  const check = result.current.isOwnCreation;
  expect(check('42', 999)).toBe(true);
  expect(check('42', 998)).toBe(false);
  expect(check('73', 999)).toBe(false);
  await rerender({ ...initial, ...created, userId: '73' });
  expect(check('42', 999)).toBe(false);
  await rerender({ ...initial, ...created });
  expect(check('42', 999)).toBe(false);
});

it.each(['owner', 'context', 'authorization'])('does not grant access for a late creation response after %s ABA', async change => {
  let resolve!: (data: TravelFormData) => void;
  jest.mocked(saveFormData).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  const { result, rerender } = await renderHook((props: typeof initial) => useTravelFormData(props), { initialProps: initial });
  await act(() => result.current.setFormData(edit));
  let saving!: ReturnType<typeof result.current.handleManualSave>;
  await act(() => { saving = result.current.handleManualSave(); });
  await waitFor(() => expect(saveFormData).toHaveBeenCalledTimes(1));
  const next = change === 'owner' ? { userId: '73' } : change === 'context'
    ? { creationContextKey: 'entry-B' } : { authReady: false };
  await rerender({ ...initial, ...next });
  await rerender(initial);
  await act(async () => {
    resolve({ ...edit(result.current.formData), id: '999' });
    await saving;
  });
  await rerender({ ...initial, ...created });
  expect(fetchTravel).toHaveBeenCalledWith(999);
  expect(result.current.isOwnCreation('42', 999)).toBe(false);
});
