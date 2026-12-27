import { render, waitFor } from '@testing-library/react-native';
import { mockUseRouter, resetExpoRouterMocks } from '../helpers/expoRouterMock';
import { createQueryWrapper } from '../helpers/testQueryClient';
import {
  mockFetchMyTravels,
  mockUnwrapMyTravelsPayload,
  resetTravelsApiMocks,
} from '../helpers/mockTravelsApi';
import { createAuthValue } from '../helpers/mockContextValues';
import ExportScreen from '@/app/(tabs)/export';
import NativeExportScreen from '@/app/(tabs)/export.native';
import { useAuth } from '@/context/AuthContext';
import { useIsFocused } from 'expo-router';

jest.mock('@/context/AuthContext');

jest.mock('expo-router', () => ({
  usePathname: () => '/export',
  useRouter: mockUseRouter,
  useIsFocused: jest.fn(),
}));

jest.mock('@/utils/analytics', () => ({
  sendAnalyticsEvent: jest.fn(),
}));


jest.mock('@/components/seo/LazyInstantSEO', () => {
  return () => null;
});

jest.mock('@/components/listTravel/ListTravelBase', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  return function MockListTravel() {
    return (
      <View testID="list-travel">
        <Text>ListTravel</Text>
      </View>
    );
  };
});

jest.mock('@expo/vector-icons', () => ({
  Feather: ({ name, ...props }: { name: string; [key: string]: unknown }) => {
    const React = require('react');
    const { View } = require('react-native');
    return React.createElement(View, { testID: `feather-${name}`, ...props });
  },
}));

jest.mock('@/api/travelsApi', () => ({
  fetchMyTravels: mockFetchMyTravels,
  unwrapMyTravelsPayload: mockUnwrapMyTravelsPayload,
}));

const mockUseAuth = useAuth as jest.MockedFunction<typeof useAuth>;
const mockUseIsFocused = useIsFocused as jest.MockedFunction<typeof useIsFocused>;

describe('ExportScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetExpoRouterMocks();
    resetTravelsApiMocks();
    mockUseIsFocused.mockReturnValue(true);
  });

  it('shows login empty state for unauthenticated users', async () => {
    const { Wrapper } = createQueryWrapper();
    mockUseAuth.mockReturnValue(createAuthValue({
      isAuthenticated: false,
      userId: null,
    }));

    const { getByText } = await render(<ExportScreen />, { wrapper: Wrapper });

    // Title contains a non-breaking hyphen (U+2011); rendered via EmptyState Text.
    // Match with a regex to be resilient to font-rendering normalisation.
    expect(getByText(/Войдите.*PDF.*книгу/)).toBeTruthy();
    expect(mockFetchMyTravels).not.toHaveBeenCalled();
  });

  it('does not show empty state until userId is available', async () => {
    const { Wrapper } = createQueryWrapper();
    mockUseAuth.mockReturnValue(createAuthValue({
      isAuthenticated: true,
      userId: null,
    }));

    const { queryByText } = await render(<ExportScreen />, { wrapper: Wrapper });

    // isCountQueryEnabled=false → query disabled → shouldShowEmptyState=false.
    // Suspense with a mocked (sync) ListTravelBase resolves immediately, so
    // the fallback "Загрузка…" is never shown. Assert only the absence of
    // the empty-state message.
    expect(
      queryByText('Нет опубликованных путешествий')
    ).toBeNull();
    expect(mockFetchMyTravels).not.toHaveBeenCalled();
  });

  it.each([ExportScreen, NativeExportScreen])('explains why only drafts cannot form a book (%p)', async Screen => {
    const { Wrapper } = createQueryWrapper();
    mockUseAuth.mockReturnValue(createAuthValue({
      isAuthenticated: true,
      userId: '123',
    }));
    mockFetchMyTravels.mockResolvedValueOnce([]);

    const { findByText, queryByTestId } = await render(<Screen />, { wrapper: Wrapper });

    expect(
      await findByText('Нет опубликованных путешествий')
    ).toBeTruthy();
    expect(queryByTestId('list-travel')).toBeNull();
    expect(mockFetchMyTravels).toHaveBeenCalledWith({
      user_id: '123',
      perPage: 1,
      throwOnError: true,
    });
  });

  it('falls back to the list when count query fails', async () => {
    const { Wrapper } = createQueryWrapper();
    mockUseAuth.mockReturnValue(createAuthValue({
      isAuthenticated: true,
      userId: '123',
    }));
    mockFetchMyTravels.mockRejectedValueOnce(new Error('boom'));

    const { getByTestId, queryByText } = await render(<ExportScreen />, { wrapper: Wrapper });

    await waitFor(() => {
      expect(getByTestId('list-travel')).toBeTruthy();
    });

    expect(
      queryByText('Нет опубликованных путешествий')
    ).toBeNull();
  });
});
