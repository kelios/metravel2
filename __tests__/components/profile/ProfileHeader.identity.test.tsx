import React from 'react';
import { act, render } from '@testing-library/react-native';
import type { TestInstance } from 'test-renderer';
import { i18n } from '@/i18n';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import type { UserProfileDto } from '@/api/user';

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ isMobile: true, isHydrated: true, width: 390, height: 844 }),
}));

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => new Proxy({}, { get: () => '#334455' }),
}));

jest.mock('@/components/ui/ImageCardMedia', () => () => null);
jest.mock('@/components/profile/ProfileMenu', () => ({ ProfileMenu: () => null }));
jest.mock('@/components/profile/CoverTopoTexture', () => ({ CoverTopoTexture: () => null }));
jest.mock('@/components/profile/ProfileHeaderQuickActions', () => {
  const { View: RNView } = require('react-native');
  return { ProfileHeaderQuickActions: () => <RNView /> };
});

const baseProps = {
  user: { name: 'Julia I', email: 'julia@tut.by', avatar: null },
  onEdit: jest.fn(),
  onLogout: jest.fn(),
  onAvatarUpload: jest.fn(),
  onQuickAction: jest.fn(),
};

describe('ProfileHeader identity (#847)', () => {
  it('does not render verified copy/badge for a verified profile', async () => {
    const profile = { is_verified: true, organizer_status: 'experienced' } as unknown as UserProfileDto;

    const { queryByText } = await render(
      <ProfileHeader {...baseProps} profile={profile} rank={{ level: 5, title: 'Эксперт' }} />
    );

    expect(queryByText('Проверенный')).toBeNull();
    expect(queryByText(/Аккаунт подтверждён/i)).toBeNull();
    expect(queryByText('Организатор с опытом')).toBeNull();
  });

  it('renders the compact rank chip under the name', async () => {
    const profile = { is_verified: true } as unknown as UserProfileDto;

    const { getByTestId } = await render(
      <ProfileHeader {...baseProps} profile={profile} rank={{ level: 5, title: 'Эксперт' }} />
    );

    const nameRow = getByTestId('profile-header-name-row');
    const metaRow = getByTestId('profile-header-meta-row');
    const hostsWithText = (root: TestInstance, text: string) =>
      root.queryAll((node) => node.props.children === text);

    expect(hostsWithText(nameRow, 'Julia I').length).toBeGreaterThan(0);
    expect(hostsWithText(nameRow, 'Ур.5 · Эксперт')).toHaveLength(0);
    expect(hostsWithText(metaRow, 'Ур.5 · Эксперт').length).toBeGreaterThan(0);
  });
  it('keeps the existing rank chip localized across five languages without changing rank data (#5302)', async () => {
    const previous = i18n.language;
    const rank = { level: 4, title: 'Проводник' };
    const view = await render(<ProfileHeader {...baseProps} rank={rank} />);
    try {
      for (const [locale, title] of [
        ['ru', 'Проводник'], ['be', 'Правадыр'], ['uk', 'Провідник'],
        ['pl', 'Przewodnik'], ['en', 'Guide'],
      ]) {
        await act(async () => { await i18n.changeLanguage(locale); });
        const chip = i18n.t('profile:components.profile.ProfileHeader.ur_value1_value2_735cc6bf', {
          value1: rank.level, value2: title,
        });
        expect(view.getByTestId('profile-header-meta-row').queryAll((node) => node.props.children === chip).length).toBeGreaterThan(0);
      }
    } finally { await act(async () => { await i18n.changeLanguage(previous); }); }
  });

});
