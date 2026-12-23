import { fireEvent, render } from '@testing-library/react-native';
import MyApplicationsList from '@/components/trips/MyApplicationsList';

const mockPush = jest.fn();
const mockCancel = jest.fn();
let mockQuery: { data?: unknown[]; isPending: boolean; isError: boolean };
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/hooks/useAuthedQuerySettled', () => ({ useAuthedQuerySettled: (query: { isPending: boolean }) => !query.isPending }));
jest.mock('@/hooks/usePublicTripsApi', () => ({
  useMyTripApplications: () => mockQuery,
  useCancelApplication: () => ({ mutate: mockCancel }),
}));

describe('empty trip applications', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockCancel.mockClear();
  });

  it('pushes the public catalog only from a successfully loaded empty list', async () => {
    mockQuery = { data: [], isPending: false, isError: false };
    const screen = await render(<MyApplicationsList />);
    await fireEvent.press(screen.getByTestId('my-applications-find'));
    expect(mockPush).toHaveBeenCalledWith('/trips');
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it.each([
    { isPending: true, isError: false },
    { isPending: false, isError: true },
    { isPending: false, isError: false, data: [{ id: 1, tripId: 2, tripTitle: 'Trip', message: '', status: 'pending' }] },
  ])('does not render the empty-list action for other states', async (query) => {
    mockQuery = query;
    const screen = await render(<MyApplicationsList />);
    expect(screen.queryByTestId('my-applications-find')).toBeNull();
  });
});
