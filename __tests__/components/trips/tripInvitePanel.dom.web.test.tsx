/** @jest-environment jsdom */
import type React from 'react';
import type { PlannedTrip } from '@/api/plannedTrips';

let createElement: typeof import('react').createElement;
let render: typeof import('@testing-library/react/pure').render;
let cleanup: typeof import('@testing-library/react/pure').cleanup;
let fireEvent: typeof import('@testing-library/react/pure').fireEvent;
let TripInvitePanel: React.ComponentType<{ trip: PlannedTrip }>;
const mockMutate = jest.fn();
const subscribers = [
  { id: 202, user: 202, first_name: 'Synthetic Alpha', last_name: 'Fixture' },
  { id: 303, user: 303, first_name: 'Synthetic Beta', last_name: 'Fixture' },
];
const trip = { id: 42, isOwner: true, organizer: { id: 101 }, title: 'Synthetic planning fixture' } as PlannedTrip;

beforeAll(() => {
  jest.resetModules();
  jest.doMock('react-native', () => jest.requireActual('react-native-web'));
  jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }));
  jest.doMock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => '101' }));
  jest.doMock('@/utils/catalogMatchScope', () => ({
    subscribeCatalogMatchScope: () => () => {}, getCatalogMatchScopeKey: () => 'fixture', getNoCatalogMatchScope: () => null,
  }));
  jest.doMock('@/hooks/useCommittedSettingsOwnerScope', () => { const lease = { getScope: () => 'fixture' }; return { useCommittedSettingsOwnerScope: () => lease }; });
  jest.doMock('@/hooks/useSubscriptionsData', () => ({ useInviteSubscribers: () => ({ subscribers, subscribersLoading: false }) }));
  jest.doMock('@/hooks/usePlannedTripsApi', () => ({ useInviteParticipants: () => ({ mutate: mockMutate, isPending: false }) }));
  jest.doMock('@/utils/externalLinks', () => ({ openExternalUrl: jest.fn() }));
  jest.doMock('@/utils/shareTripPlan', () => ({ shareTripPlan: jest.fn() }));
  jest.doMock('@/utils/tripPlanLinks', () => ({ buildTripPlanUrl: () => '/trips/plan/42', buildTripTelegramShareUrl: () => '/trips/plan/42' }));
  jest.doMock('@/api/user', () => ({ normalizeProfileName: (value: unknown) => typeof value === 'string' ? value.trim() : '', resolveProfileFullName: (value: typeof subscribers[number]) => `${value.first_name} ${value.last_name}` }));
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => ({ border: '#ddd', error: '#d00', primary: '#0a7', primaryText: '#064', primaryDark: '#064', success: '#080', surface: '#fff', surfaceMuted: '#eef', text: '#111', textMuted: '#666', textSecondary: '#333' }) }));
  jest.doMock('@/components/ui/Button', () => {
    const { createElement } = jest.requireActual('react');
    return ({ label, onPress, disabled, testID }: { label: string; onPress: () => void; disabled?: boolean; testID?: string }) => createElement('button', { 'data-testid': testID, onClick: onPress, disabled }, label);
  });
  jest.doMock('@/components/ui/ButtonGroup', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
  ;({ createElement } = require('react'));
  ;({ render, cleanup, fireEvent } = require('@testing-library/react/pure'));
  TripInvitePanel = require('@/components/trips/planning/TripInvitePanel').default;
});
afterEach(() => { cleanup(); mockMutate.mockClear(); });

it('exposes actual checkbox state and selects/removes two invitees using Enter and Space without inviting', () => {
  const ui = render(createElement(TripInvitePanel, { trip }));
  const a = ui.getByRole('checkbox', { name: 'Synthetic Alpha Fixture' });
  const b = ui.getByRole('checkbox', { name: 'Synthetic Beta Fixture' });
  const submit = ui.getByTestId('trip-invite-submit') as HTMLButtonElement;
  const pressKey = (element: HTMLElement, key: string) => {
    element.focus();
    expect(document.activeElement).toBe(element);
    fireEvent.keyDown(element, { key });
    fireEvent.keyUp(element, { key });
  };
  const assertState = (alpha: boolean, beta: boolean, count: number) => {
    expect(a.getAttribute('aria-checked')).toBe(String(alpha));
    expect(b.getAttribute('aria-checked')).toBe(String(beta));
    expect(submit.textContent).toContain(`(${count})`);
    expect(submit.disabled).toBe(count === 0);
  };
  assertState(false, false, 0);
  pressKey(a, 'Enter');
  assertState(true, false, 1);
  pressKey(b, ' ');
  assertState(true, true, 2);
  expect(ui.getByTestId('trip-invite-selected-names').textContent).toContain('Synthetic Alpha Fixture, Synthetic Beta Fixture');
  // Holding Space cannot toggle repeatedly or scroll the page.
  expect(fireEvent.keyDown(b, { key: ' ', repeat: true })).toBe(false);
  assertState(true, true, 2);
  pressKey(a, ' ');
  assertState(false, true, 1);
  expect(ui.getByTestId('trip-invite-selected-names').textContent).not.toContain('Synthetic Alpha Fixture');
  pressKey(b, 'Enter');
  assertState(false, false, 0);
  expect(ui.queryByTestId('trip-invite-selected-names')).toBeNull();
  expect(mockMutate).not.toHaveBeenCalled();
});
