import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { useUpsertTravelController } from '@/components/travel/upsert/useUpsertTravelController';
import { saveFormData, saveTravelContent } from '@/api/misc';
import { useTravelFormData } from '@/hooks/useTravelFormData';
import type { TravelFormData } from '@/types/types';
import { showToastMessage } from '@/utils/toast';

jest.mock('@/api/misc', () => ({
  saveFormData: jest.fn(async data => ({ ...data, id: '601' })),
  saveTravelContent: jest.fn(), uploadImage: jest.fn(),
}));
jest.mock('@/api/travelsApi', () => ({ fetchTravel: jest.fn() }));
jest.mock('@/utils/toast', () => ({ showToastMessage: jest.fn() }));

const mockRouter = { replace: jest.fn(), back: jest.fn(), setParams: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({}),
  usePreventRemove: jest.fn(),
}));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ userId: '42', authReady: true, isAuthenticated: true, isSuperuser: false }),
}));
jest.mock('@/hooks/useTravelFilters', () => ({
  useTravelFilters: () => ({ filters: { countries: [] }, isLoading: false }),
}));

const options = {
  travelId: null, isNew: true, userId: '42', isSuperAdmin: false,
  isAuthenticated: true, authReady: true,
};
const tick = () => act(async () => { await jest.advanceTimersByTimeAsync(6100); });

describe('first server draft', () => {
  beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); });
  afterEach(() => { jest.useRealTimers(); });

  it('keeps new visits clean through idle, empty editor changes, a save attempt and exit', async () => {
    for (const description of ['', '<p><br></p>', '<div>&nbsp;&#8203;</div>']) {
      const { result, unmount } = await renderHook(() => useTravelFormData(options));
      await tick();
      expect(saveFormData).not.toHaveBeenCalled();
      await act(() => result.current.setFormData(data => ({ ...data, name: '  ', description })));
      await tick();
      expect(saveFormData).not.toHaveBeenCalled();
      expect(result.current.autosave.hasUnsavedChanges).toBe(false);
      await act(async () => {
        await result.current.autosave.saveNow();
        expect(await result.current.handleManualSave()).toBeUndefined();
      });
      expect(result.current.formData.id).toBeNull();
      expect(showToastMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
      await unmount();
      await tick();
      expect(saveFormData).not.toHaveBeenCalled();
      expect(saveTravelContent).not.toHaveBeenCalled();
    }
  });

  it('clears the pending status when input is removed before the first save', async () => {
    const { result } = await renderHook(() => useTravelFormData(options));
    await act(() => result.current.setFormData(data => ({ ...data, name: 'Алтай' })));
    await act(() => result.current.setFormData(data => ({ ...data, name: '' })));
    await tick();
    expect(saveFormData).not.toHaveBeenCalled();
    expect(result.current.autosave.hasUnsavedChanges).toBe(false);
    expect(result.current.autosave.phase).toBe('clean');
  });

  it('keeps a short title on the device when Save and Exit cannot create a draft', async () => {
    const original = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    localStorage.clear();
    try {
      const first = await renderHook(() => useUpsertTravelController());
      const { result } = first;
      await act(() => result.current.setFormData(data => ({ ...data, name: 'Ал' })));
      await tick();
      await act(async () => { expect(await result.current.handleManualSave()).toBeUndefined(); });
      await act(() => result.current.wizard.handleExit());
      expect(result.current.wizard.exitPrompt).not.toBeNull();
      await act(async () => { await result.current.wizard.handleExitSaveAndLeave(); });
      expect(result.current.wizard.exitPrompt).not.toBeNull();
      expect(result.current.formData.name).toBe('Ал');
      expect(showToastMessage).toHaveBeenCalledWith(expect.objectContaining({
        type: 'info', text2: 'Минимум 3 символа для сохранения черновика',
      }));
      expect(mockRouter.replace).not.toHaveBeenCalled();
      expect(mockRouter.back).not.toHaveBeenCalled();
      expect(mockRouter.setParams).not.toHaveBeenCalled();
      expect(showToastMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
      await first.unmount();

      const second = await renderHook(() => useUpsertTravelController());
      await tick();
      expect(second.result.current.draftRecovery.hasPendingDraft).toBe(true);
      await act(async () => { await second.result.current.draftRecovery.recoverDraft(); });
      expect(second.result.current.formData.name).toBe('Ал');
      await tick();
      expect(saveFormData).not.toHaveBeenCalled();
      await second.unmount();
    } finally {
      localStorage.clear();
      Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
    }
  });

  it('does not turn a short title into a server placeholder and keeps the text available locally', async () => {
    const { result } = await renderHook(() => useTravelFormData(options));
    await act(() => result.current.setFormData(data => ({ ...data, name: 'A' })));
    await tick();
    expect(saveFormData).not.toHaveBeenCalled();
    expect(result.current.autosave.hasUnsavedChanges).toBe(true);
    expect(result.current.formData.name).toBe('A');
    await act(() => result.current.setFormData(data => ({ ...data, name: 'Алтай' })));
    await tick();
    expect(saveFormData).toHaveBeenCalledTimes(1);
    expect(result.current.formData.id).toBe('601');
    await act(async () => { await result.current.handleManualSave(); });
    expect(saveFormData).toHaveBeenCalledTimes(2);
    expect(jest.mocked(saveFormData).mock.calls[1][0].id).toBe(601);
  });

  it.each([
    { description: '<p>Я</p>' }, { plus: '<img src="/media/photo.jpg">' }, { countries: ['616'] },
    { travel_image_thumb_url: 'blob:chosen' }, { visa: true }, { meta_description: 'Дорога' },
  ])('allows first autosave with just %j', async patch => {
    const { result } = await renderHook(() => useTravelFormData(options));
    await act(() => result.current.setFormData(data => ({ ...data, ...patch })));
    await tick();
    expect(saveFormData).toHaveBeenCalledTimes(1);
    expect(result.current.formData.id).toBe('601');
  });

  it('checks the merged manual snapshot so a first route point can get its ID immediately', async () => {
    const { result } = await renderHook(() => useTravelFormData(options));
    await act(async () => {
      await result.current.handleManualSave({
        ...result.current.formData, coordsMeTravel: [{ lat: 51, lng: 31, address: 'Город' }],
      });
    });
    expect(saveFormData).toHaveBeenCalledTimes(1);
    expect(result.current.formData.id).toBe('601');
  });

  it('reserves an ID only for a selected note photo and keeps the flag out of the API', async () => {
    const { result } = await renderHook(() => useTravelFormData({ ...options, initialPublicationFormat: 'note' }));
    await act(async () => { await result.current.handleManualSave(); });
    expect(saveFormData).not.toHaveBeenCalled();
    await act(async () => { await result.current.handleManualSave(result.current.formData, { forPhotoUpload: true }); });
    expect(saveFormData).toHaveBeenCalledTimes(1);
    expect(result.current.formData.id).toBe('601');
    expect(jest.mocked(saveFormData).mock.calls[0][2]).not.toHaveProperty('forPhotoUpload');
  });

  it('uses the assigned ID when a last-step draft save waited behind the first autosave', async () => {
    let complete!: (data: TravelFormData) => void;
    const response = new Promise<TravelFormData>(resolve => { complete = resolve; });
    jest.mocked(saveFormData).mockImplementationOnce(() => response);
    const { result } = await renderHook(() => useTravelFormData(options));
    await act(() => result.current.setFormData(data => ({ ...data, name: 'Алтай' })));
    await tick();
    const snapshot = result.current.formData;
    expect(snapshot.id).toBeNull();
    await act(async () => {
      const queued = result.current.handleManualSave(snapshot, { intent: 'save' });
      complete({ ...snapshot, id: '601', slug: 'altay-601' });
      await queued;
    });
    expect(saveFormData).toHaveBeenCalledTimes(2);
    expect(jest.mocked(saveFormData).mock.calls[1][0]).toMatchObject({ id: 601, slug: 'altay-601' });
  });

  it('does not retry a failed create with a cleared snapshot', async () => {
    let fail!: (error: Error) => void;
    const response = new Promise<TravelFormData>((_, reject) => { fail = reject; });
    jest.mocked(saveFormData).mockImplementationOnce(() => response);
    const { result } = await renderHook(() => useTravelFormData(options));
    await act(() => result.current.setFormData(data => ({ ...data, name: 'Алтай' })));
    await tick();
    await act(() => result.current.setFormData(data => ({ ...data, name: '' })));
    await act(async () => { fail(new Error('Network failed')); });
    await tick();
    expect(saveFormData).toHaveBeenCalledTimes(1);
    expect(result.current.autosave).toMatchObject({ phase: 'clean', error: null, hasUnsavedChanges: false });
    expect(result.current.formData.id).toBeNull();
  });

  it('keeps the assigned ID when the author clears text during the first autosave', async () => {
    let complete!: (data: TravelFormData) => void;
    const response = new Promise<TravelFormData>(resolve => { complete = resolve; });
    jest.mocked(saveFormData).mockImplementationOnce(() => response);
    const { result } = await renderHook(() => useTravelFormData(options));
    await act(() => result.current.setFormData(data => ({ ...data, name: 'Алтай' })));
    await tick();
    const [submitted, signal] = jest.mocked(saveFormData).mock.calls[0];
    await act(() => result.current.setFormData(data => ({ ...data, name: '' })));
    await act(async () => { await result.current.autosave.saveNow(); });
    expect(signal?.aborted).toBe(false);
    await act(async () => { complete({ ...submitted, id: '601' }); });
    expect(result.current.formData.id).toBe('601');
    expect(result.current.formData.name).toBe('');
  });
});
