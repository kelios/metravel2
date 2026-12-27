import { useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useThemedColors } from '@/hooks/useTheme';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { ProfileTabs, type ProfileTabKey } from '@/components/profile/ProfileTabs';
import { resolveProfileHeaderLayout } from '@/components/profile/profileHeaderLayout';
import { useResponsive } from '@/hooks/useResponsive';
import type { ProfileHeaderActionKey } from '@/components/profile/ProfileHeaderQuickActions';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import Button from '@/components/ui/Button';
import type { createProfileScreenStyles } from './profileScreen.styles';
import { translate as i18nT } from '@/i18n'


type ProfileScreenStyles = ReturnType<typeof createProfileScreenStyles>;

interface ProfileHeaderSectionProps {
  styles: ProfileScreenStyles;
  profileLoading: boolean;
  userProp: { name: string; email: string; avatar?: string | null };
  profile: Parameters<typeof ProfileHeader>[0]['profile'];
  rank?: { level: number; title: string } | null;
  unreadMessagesCount: number;
  handleEdit: () => void;
  handleLogout: () => void;
  pickAndUpload: () => void;
  avatarUploading: boolean;
  handleHeaderAction: (key: ProfileHeaderActionKey) => void;
  onRankPress?: () => void;
  activeTab: ProfileTabKey;
  handleProfileTabChange: (tab: ProfileTabKey) => void;
  /** `null` в значении — счётчик недоступен, бейдж покажет «—» (#1865). */
  tabCounts: Partial<Record<ProfileTabKey, number | null>>;
  webTabIdPrefix?: string;
  tabActions?: ReactNode;
  compactTravelFilterAction?: ReactNode;
}

export function ProfileHeaderSection({
  styles,
  profileLoading,
  userProp,
  profile,
  rank,
  unreadMessagesCount,
  handleEdit,
  handleLogout,
  pickAndUpload,
  avatarUploading,
  handleHeaderAction,
  onRankPress,
  activeTab,
  handleProfileTabChange,
  tabCounts,
  webTabIdPrefix,
  tabActions,
  compactTravelFilterAction,
}: ProfileHeaderSectionProps) {
  // Шапка монтируется только после гидратации (`ProfileScreen` держит спиннер до
  // `authReady`), узла нет в статическом HTML: `clientOnly` снимает нулевой кадр
  // width = 0, который рисовал обычную геометрию и прыгал в узкую (#2174).
  const { width } = useResponsive({ clientOnly: true });
  // Скелет повторяет геометрию шапки из того же слоя (#2141): обложка и кольцо
  // аватара; быстрые действия живут в обложке, отдельного ряда нет.
  const headerLayout = resolveProfileHeaderLayout(width);
  const skeletonAvatar = headerLayout.avatarSize + headerLayout.avatarBorder * 2;

  return (
    <View style={[styles.headerComponent, styles.fullRow]}>
      {profileLoading ? (
        <View style={styles.skeletonWrap}>
          <SkeletonLoader width="100%" height={headerLayout.coverHeight} borderRadius={0} />
          <View style={[styles.skeletonIdentityRow, { marginTop: -headerLayout.avatarOverlap }]}>
            <SkeletonLoader width={skeletonAvatar} height={skeletonAvatar} borderRadius={skeletonAvatar / 2} />
            <View style={[styles.skeletonIdentityText, { paddingTop: headerLayout.avatarOverlap }]}>
              <SkeletonLoader width={180} height={22} borderRadius={4} />
              <SkeletonLoader width={140} height={16} borderRadius={4} />
              <SkeletonLoader width={200} height={14} borderRadius={4} />
            </View>
          </View>
          {/* Tabs */}
          <View style={styles.skeletonStatsRow}>
            <SkeletonLoader width="100%" height={48} borderRadius={24} />
          </View>
        </View>
      ) : (
        <>
          <ProfileHeader
            user={userProp}
            profile={profile}
            rank={rank}
            unreadMessagesCount={unreadMessagesCount}
            onEdit={handleEdit}
            onLogout={handleLogout}
            onQuickAction={handleHeaderAction}
            onRankPress={onRankPress}
            onAvatarUpload={pickAndUpload}
            avatarUploading={avatarUploading}
          />
          <View style={styles.tabRailRow}>
            <View style={styles.tabRail}>
              <ProfileTabs
                activeTab={activeTab}
                onChangeTab={handleProfileTabChange}
                counts={tabCounts}
                webTabIdPrefix={webTabIdPrefix}
              />
            </View>
            {compactTravelFilterAction ? (
              <View style={styles.tabRailAction}>{compactTravelFilterAction}</View>
            ) : null}
          </View>
        </>
      )}
      {tabActions}
    </View>
  );
}

export function ProfileTabClearAction({ styles, onPress }: {
  styles: ProfileScreenStyles;
  onPress: () => void;
}) {
  const colors = useThemedColors();
  // «Очистить» — разрушающее ВТОРОСТЕПЕННОЕ действие над списком вкладки.
  // Залитый `danger` делал его самым контрастным пятном экрана на телефоне
  // (#1670), поэтому здесь ghost без заливки и рамки: вес несёт только красная
  // подпись с иконкой корзины. Подтверждение удаления остаётся на месте.
  const clearIcon = useMemo(
    () => <Feather name="trash-2" size={16} color={colors.danger} />,
    [colors.danger]
  );
  const clearLabelStyle = useMemo(() => ({ color: colors.danger }), [colors.danger]);
  // Web-hover варианта `ghost` возвращает заливку `primarySoft` (Button.tsx:330),
  // то есть под красной подписью проступал бы БРЕНДОВЫЙ тон. Перекрываем своим
  // мягким danger-фоном: наведение остаётся заметным, но не «первичным».
  const clearHoverStyle = useMemo(
    () => ({ backgroundColor: colors.dangerSoft }),
    [colors.dangerSoft]
  );

  return (
    <View style={styles.tabActions}>
      <View style={styles.tabActionsRow}>
        <Button
          label={i18nT('profile:components.screens.profile.ProfileHeaderSection.ochistit_0cf8b203')}
          onPress={onPress}
          variant="ghost"
          size="sm"
          icon={clearIcon}
          labelStyle={clearLabelStyle}
          hoverStyle={clearHoverStyle}
        />
      </View>
    </View>
  );
}
