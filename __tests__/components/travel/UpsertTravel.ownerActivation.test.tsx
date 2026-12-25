import { render, fireEvent, act } from '@testing-library/react-native';
import UpsertTravel from '@/components/travel/UpsertTravel';
import { beginAuthPublication, resetAuthTransitionForTests } from '@/utils/authTransition';
let mockUserId: string | null = 'A';
let mockReady = true;
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ userId: mockUserId, authReady: mockReady }) }));
jest.mock('expo-router', () => ({ usePathname: () => '/travel/new' }));
jest.mock('@/components/seo/LazyInstantSEO', () => () => null);
jest.mock('@/components/travel/upsert/PendingPointPhotoSession', () => ({ PendingPointPhotoSession: ({ children }: any) => children }));
jest.mock('@/components/travel/upsert/useUpsertTravelController', () => ({ useUpsertTravelController: () => ({ isNew: true, formData: { id: null, name: '' } }) }));
jest.mock('@/components/travel/upsert/UpsertTravelView', () => {
  const React = require('react'); const { TextInput, Text } = require('react-native');
  return function MockView({ privateViewPending }: { privateViewPending: boolean }) { const [draft, setDraft] = React.useState(''); return privateViewPending ? <Text testID="owner-pending">Verifying</Text> : <TextInput testID="owner-draft" value={draft} onChangeText={setDraft} />; };
});
describe('UpsertTravel owner-specific authoritative form activation', () => {
  beforeEach(() => { resetAuthTransitionForTests(); mockUserId = 'A'; mockReady = true; });
  it('retains the same owner through unresolved credentials but recreates on verified account change', async () => {
    const ui = await render(<UpsertTravel />);
    await fireEvent.changeText(ui.getByTestId('owner-draft'), 'private A draft');
    let verification: ReturnType<typeof beginAuthPublication>;
    await act(async () => { verification = beginAuthPublication('verification'); });
    mockUserId = null; mockReady = true;
    await ui.rerender(<UpsertTravel />);
    expect(ui.queryByTestId('owner-draft')).toBeNull();
    expect(ui.getByTestId('owner-pending')).toBeTruthy();
    mockUserId = 'A';
    await act(async () => { verification!.finish(true); });
    expect(ui.getByTestId('owner-draft').props.value).toBe('private A draft');
    mockUserId = 'B';
    await ui.rerender(<UpsertTravel />);
    expect(ui.getByTestId('owner-draft').props.value).toBe('');
    await fireEvent.changeText(ui.getByTestId('owner-draft'), 'private B draft');
    mockUserId = 'A';
    await ui.rerender(<UpsertTravel />);
    expect(ui.getByTestId('owner-draft').props.value).toBe('');
  });
  it('remounts the whole form when the real publication lease finishes after B was published', async () => {
    const ui = await render(<UpsertTravel />);
    await fireEvent.changeText(ui.getByTestId('owner-draft'), 'private A draft');
    let publication: ReturnType<typeof beginAuthPublication>;
    await act(async () => { publication = beginAuthPublication('issuance'); });
    // Mimic the raw Zustand publication first: B is visible to the caller but
    // the common transition lease still blocks owner activation.
    mockUserId = 'B';
    await ui.rerender(<UpsertTravel />);
    expect(ui.queryByTestId('owner-draft')).toBeNull();
    expect(ui.getByTestId('owner-pending')).toBeTruthy();
    // No rerender, store update or prop change follows finish. The real barrier
    // listener alone must retire the A form before B can edit.
    await act(async () => { publication!.finish(true); });
    expect(ui.getByTestId('owner-draft').props.value).toBe('');
    await fireEvent.changeText(ui.getByTestId('owner-draft'), 'private B draft');
    expect(ui.getByTestId('owner-draft').props.value).toBe('private B draft');
  });

});
