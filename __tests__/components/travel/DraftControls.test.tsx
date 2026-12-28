import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import DraftControls from '@/components/travel/upsert/DraftControls';
import type { UpsertTravelController } from '@/components/travel/upsert/useUpsertTravelController';
import { chooseDraftText, saveDraftText } from '@/components/travel/upsert/draftTextFile';
import { getThemedColors } from '@/hooks/useTheme';

let mockGeneration = 1;
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => mockGeneration }));
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => 1 }));
jest.mock('@/utils/authTransition', () => ({ isAuthTransitionBlocked: () => false }));
jest.mock('@/components/travel/upsert/draftTextFile', () => ({ chooseDraftText: jest.fn(), saveDraftText: jest.fn() }));

const colors = getThemedColors(false);
const setup = () => {
  const draft = {
    activation: { key: 'A' }, isCurrent: () => true,
    hasPendingDraft: false, draftTimestamp: null, isRecovering: false,
    recoverDraft: jest.fn(), dismissDraft: jest.fn(), flushDraft: jest.fn(),
    localSaveError: new Error('quota'), exportText: jest.fn(() => 'copy'),
    applyText: jest.fn(), changeRetention: jest.fn(), retentionDays: 1,
    retentionFailed: false, recoveryFailed: false,
  } satisfies UpsertTravelController['draftRecovery'];
  return { draft, ui: <DraftControls draft={draft} colors={colors} /> };
};

beforeEach(() => {
  mockGeneration = 1;
  jest.clearAllMocks();
});

it('offers a manual backup without automatic export', async () => {
  const { draft, ui } = setup();
  const screen = await render(ui);
  expect(screen.getByText(/без фото, видео и ссылок/)).toBeTruthy();
  expect(draft.exportText).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Скачать'));
  expect(saveDraftText).toHaveBeenCalledWith('copy', expect.any(Function));
});

it('requires preview confirmation and allows cancellation', async () => {
  const { draft, ui } = setup();
  jest.mocked(chooseDraftText).mockResolvedValue({ description: 'Text preview' });
  const screen = await render(ui);
  for (const action of ['Отмена', 'Применить']) {
    await fireEvent.press(screen.getByLabelText('Копия на устройстве'));
    await fireEvent.press(screen.getByText('Загрузить копию текста из файла'));
    expect(await screen.findByText('Text preview')).toBeTruthy();
    expect(draft.applyText).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText(action));
  }
  expect(draft.applyText).toHaveBeenCalledWith({ description: 'Text preview' });
});

it('rejects a stale import when the account session changes', async () => {
  const { draft, ui } = setup();
  let resolve!: (value: { name: string }) => void;
  jest.mocked(chooseDraftText).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  const screen = await render(ui);
  await fireEvent.press(screen.getByLabelText('Копия на устройстве'));
  await fireEvent.press(screen.getByText('Загрузить копию текста из файла'));
  await waitFor(() => expect(chooseDraftText).toHaveBeenCalledTimes(1));
  mockGeneration++;
  await act(() => resolve({ name: 'Private' }));
  expect(screen.queryByText('Private')).toBeNull();
  expect(draft.applyText).not.toHaveBeenCalled();
});
