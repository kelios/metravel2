import React from 'react';
import { Platform, Share } from 'react-native';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { PublicProfileHeader } from '@/components/screens/profile/PublicProfileHeader';
import type { UserProfileDto } from '@/api/user';
import type { UserBadge, UserRank } from '@/api/achievements';
import i18n from '@/i18n/instance';
import { buildCanonicalUrl } from '@/utils/seo';
const mockCopyProfile = jest.fn().mockResolvedValue(true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (url: string) => mockCopyProfile(url) }));
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }));

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => new Proxy({}, { get: () => '#334455' }),
  useTheme: () => ({ isDark: false }),
}));

const mockResponsive = { width: 1280, isPhone: false, isLargePhone: false };
jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => mockResponsive,
  useBreakpoints: () => mockResponsive,
}));

const mockProfileStatPills = jest.fn((_props: unknown) => null);
jest.mock('@/components/profile/ProfileStatPills', () => ({
  ProfileStatPills: (props: unknown) => mockProfileStatPills(props),
}));
const mockProfileTabs = jest.fn(() => null);
jest.mock('@/components/profile/ProfileTabs', () => ({
  ProfileTabs: (props: unknown) => mockProfileTabs(props),
}));
const mockImageCardMedia = jest.fn(() => null);
jest.mock('@/components/ui/SubscribeButton', () => () => null);
jest.mock('@/components/ui/StarRating', () => () => null);
jest.mock('@/components/profile/UserSafetyMenu', () => () => null);
const mockProtectedContacts = jest.fn((_props: unknown) => null);
const mockContactsMounted = jest.fn();
jest.mock('@/components/profile/ProtectedContacts', () => {
  const { useEffect } = jest.requireActual('react');
  return (props: unknown) => {
    useEffect(() => {
      mockContactsMounted();
    }, []);
    return mockProtectedContacts(props);
  };
});
jest.mock('@/components/ui/SafetyNotice', () => () => null);
jest.mock('@/components/achievements/PeerBadgeGiveButton', () => () => null);
jest.mock('@/components/ui/ImageCardMedia', () => (props: any) => mockImageCardMedia(props));
jest.mock('@/components/profile/CoverTopoTexture', () => ({ CoverTopoTexture: () => null }));

const rank: UserRank = {
  level: 5,
  title: 'Эксперт',
  totalPoints: 1200,
  badgesCount: 8,
  currentLevelMinPoints: 1000,
  nextLevelMinPoints: 1500,
  nextLevelTitle: 'Мастер',
  isMaxLevel: false,
  progressRatio: 0.4,
  remainingPoints: 300,
  recomputedAt: null,
};

const baseProps = {
  userId: '2',
  fullName: 'Traveler',
  avatarError: false,
  onAvatarError: jest.fn(),
  isOwnProfile: false,
  socials: [],
  peerReceived: [],
  statPills: [],
  activeTab: 'travels' as const,
  onChangeTab: jest.fn(),
  tabCounts: {},
  onWriteMessage: jest.fn(),
};

const profile = { is_verified: true, participant_rating: null } as unknown as UserProfileDto;

describe('PublicProfileHeader identity (#847)', () => {
  beforeEach(() => {
    mockProfileTabs.mockClear();
    mockImageCardMedia.mockClear();
    mockProfileStatPills.mockClear();
    mockProtectedContacts.mockClear();
    mockContactsMounted.mockClear();
    Object.assign(mockResponsive, { width: 1280, isPhone: false, isLargePhone: false });
  });

  it('shows earned publication identity on web and hides it for a blocked profile', async () => {
    const originalPlatform = Platform.OS;
    Platform.OS = 'web';
    const earned: UserBadge[] = [{
      id: 5,
      earnedAt: '2026-11-06T09:00:00Z',
      badge: {
        id: 15,
        slug: 'first-travel',
        name: 'Автор MeTravel',
        description: 'Опубликуйте первую статью или заметку.',
        categorySlug: 'onboarding',
        categoryName: 'Начало',
        tier: 'bronze',
        imageUrl: null,
        points: 15,
      },
    }];
    const medal = 'Открыть награду «Автор MeTravel»';
    try {
      const view = await render(
        <PublicProfileHeader {...baseProps} profile={profile} earnedBadges={earned} />,
      );
      expect(view.getByRole('button', { name: medal })).toBeTruthy();
      await view.rerender(
        <PublicProfileHeader {...baseProps} profile={{ ...profile, is_blocked_by_me: true }} earnedBadges={earned} />,
      );
      expect(view.queryByRole('button', { name: medal })).toBeNull();
    } finally {
      Platform.OS = originalPlatform;
    }
  });

  it('renders the public profile cover as a sharp image without blur backdrop', async () => {
    await render(<PublicProfileHeader {...baseProps} profile={profile} rank={rank} />);

    expect(mockImageCardMedia).toHaveBeenCalledWith(
      expect.objectContaining({
        alt: 'Обложка профиля',
        fit: 'cover',
        blurBackground: false,
        priority: 'high',
      })
    );
  });

  it('renders the rank chip and hides the generic subtitle when rank is present', async () => {
    const { getByText, queryByText } = await render(
      <PublicProfileHeader {...baseProps} profile={profile} rank={rank} />
    );

    expect(getByText('Ур.5 · Эксперт')).toBeTruthy();
    expect(queryByText('Автор путешествий')).toBeNull();
    expect(queryByText('Проверенный')).toBeNull();
  });

  it.each([
    ['en', 'Lv.5 · Expert', 'Level 5: Expert'],
    ['be', 'Узр.5 · Эксперт', 'Узровень 5: Эксперт'],
    ['uk', 'Рів.5 · Експерт', 'Рівень 5: Експерт'],
    ['pl', 'Poz.5 · Ekspert', 'Poziom 5: Ekspert'],
    ['ru', 'Ур.5 · Эксперт', 'Уровень 5: Эксперт'],
  ] as const)('shows localized visible and spoken stock rank in %s (#4625)', async (locale, visible, spoken) => {
    await i18n.changeLanguage(locale);
    try {
      const view = await render(<PublicProfileHeader {...baseProps} profile={profile} rank={rank} />);
      expect(view.getByText(visible)).toBeTruthy();
      expect(view.getByLabelText(spoken)).toBeTruthy();
    } finally { await i18n.changeLanguage('ru'); }
  });

  // The name, the author medal and the rank used to stack as separate rows.
  it('keeps the rank chip in the name row', async () => {
    const view = await render(<PublicProfileHeader {...baseProps} profile={profile} rank={rank} />);

    const nameRow = view.getByTestId('public-profile-name-row');
    expect(within(nameRow).getByText('Traveler')).toBeTruthy();
    expect(within(nameRow).getByText('Ур.5 · Эксперт')).toBeTruthy();
  });

  it('puts contacts and counters into one row on screens wider than a phone', async () => {
    const view = await render(<PublicProfileHeader {...baseProps} profile={profile} rank={rank} />);

    expect(view.getByTestId('public-profile-summary-row')).toBeTruthy();
    expect(mockProtectedContacts).toHaveBeenLastCalledWith(expect.objectContaining({ inline: true }));
    expect(mockProfileStatPills).toHaveBeenLastCalledWith(expect.objectContaining({ embedded: true }));
  });

  it('keeps contacts and full-width counters as separate rows on a phone', async () => {
    Object.assign(mockResponsive, { width: 390, isPhone: true });
    const view = await render(<PublicProfileHeader {...baseProps} profile={profile} rank={rank} />);

    expect(view.queryByTestId('public-profile-summary-row')).toBeNull();
    expect(mockProtectedContacts).toHaveBeenLastCalledWith(expect.objectContaining({ inline: false }));
    expect(mockProfileStatPills).toHaveBeenLastCalledWith(expect.not.objectContaining({ embedded: true }));
  });

  // A remount would reset the "contact request sent" state kept inside the block.
  it('keeps the contacts block mounted when the width crosses the phone threshold', async () => {
    const view = await render(<PublicProfileHeader {...baseProps} profile={profile} rank={rank} />);
    Object.assign(mockResponsive, { width: 390, isPhone: true });
    await view.rerender(<PublicProfileHeader {...baseProps} profile={profile} rank={rank} />);

    expect(mockProtectedContacts).toHaveBeenLastCalledWith(expect.objectContaining({ inline: false }));
    expect(mockContactsMounted).toHaveBeenCalledTimes(1);
  });

  it('falls back to the generic subtitle when no rank is available', async () => {
    const { queryByText } = await render(
      <PublicProfileHeader {...baseProps} profile={profile} rank={null} />
    );

    expect(queryByText('Ур.5 · Эксперт')).toBeNull();
    expect(queryByText('Автор путешествий')).toBeTruthy();
  });

  it('keeps all own-profile sections under the shared header', async () => {
    await render(<PublicProfileHeader {...baseProps} isOwnProfile profile={profile} rank={rank} />);

    expect(mockProfileTabs).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tabKeys: ['travels', 'subscribers', 'subscriptions', 'overview'],
      })
    );
  });

  it('does not expose private subscription sections on another user profile', async () => {
    await render(<PublicProfileHeader {...baseProps} profile={profile} rank={rank} />);

    expect(mockProfileTabs).toHaveBeenLastCalledWith(
      expect.objectContaining({ tabKeys: ['travels', 'overview'] })
    );
  });
});


test('#4797 web and native share only canonical public profile URL, blocked profile is not offered', async () => {
  const originalPlatform = Platform.OS;
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
  try {
    Platform.OS = 'web';
    const props = { ...baseProps, profile: { ...profile, email: 'private@example.invalid' } as UserProfileDto,
      socials: [{ key: 'email', label: 'Private contact', value: 'private@example.invalid' }] };
    const view = await render(<PublicProfileHeader {...props} />);
    await fireEvent.press(view.getByTestId('public-profile-share'));
    await waitFor(() => expect(mockCopyProfile).toHaveBeenCalledWith(buildCanonicalUrl('/user/2')));
    expect(share).not.toHaveBeenCalled();
    Platform.OS = 'ios';
    await view.rerender(<PublicProfileHeader {...props} />);
    await fireEvent.press(view.getByTestId('public-profile-share'));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ message: buildCanonicalUrl('/user/2') }));
    await view.rerender(<PublicProfileHeader {...props} profile={{ ...profile, is_blocked_by_me: true }} />);
    expect(view.queryByTestId('public-profile-share')).toBeNull();
  } finally { Platform.OS = originalPlatform; share.mockRestore(); }
});
