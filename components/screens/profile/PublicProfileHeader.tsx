import { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Image, Platform, Share } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import * as Clipboard from 'expo-clipboard';
import { useResponsive } from '@/hooks/useResponsive';
import IconButton from '@/components/ui/IconButton';
import { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { optimizeImageUrl } from '@/utils/imageOptimization';
import { ProfileStatPills, type ProfileStatPill } from '@/components/profile/ProfileStatPills';
import { ProfileTabs, type ProfileTabKey } from '@/components/profile/ProfileTabs';
import SubscribeButton from '@/components/ui/SubscribeButton';
import StarRating from '@/components/ui/StarRating';
import UserSafetyMenu from '@/components/profile/UserSafetyMenu';
import ProtectedContacts from '@/components/profile/ProtectedContacts';
import SafetyNotice from '@/components/ui/SafetyNotice';
import PeerBadgeGiveButton from '@/components/achievements/PeerBadgeGiveButton';
import PublicationMedals from '@/components/achievements/PublicationMedals';
import Button from '@/components/ui/Button';
import type { UserProfileDto } from '@/api/user';
import type { PeerBadgeReceived, UserBadge, UserRank } from '@/api/achievements';
import ImageCardMedia from '@/components/ui/ImageCardMedia';
import { CoverTopoTexture } from '@/components/profile/CoverTopoTexture';
import { CoverScrim } from '@/components/profile/CoverScrim';
import { resolveProfileHeaderLayout, type ProfileHeaderLayout } from '@/components/profile/profileHeaderLayout';
import { achievementCatalogLabel } from '@/utils/achievementCatalogLabel'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { translate as i18nT } from '@/i18n'
import { isPhoneLayout } from '@/utils/phoneLayout';
import { METRICS } from '@/constants/layout';
import { buildCanonicalUrl } from '@/utils/seo';
import { showToast } from '@/utils/toast';


const DEFAULT_COVER_SOURCE = require('@/assets/images/profile-cover-default.jpg');

const getInitials = (name: string) =>
  name
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

interface PublicProfileHeaderProps {
  userId: string;
  fullName: string;
  profile: UserProfileDto;
  avatarError: boolean;
  onAvatarError: () => void;
  isOwnProfile: boolean;
  socials: Array<{ key: string; label: string; value: string }>;
  peerReceived: PeerBadgeReceived[];
  earnedBadges?: readonly UserBadge[];
  rank?: UserRank | null;
  statPills: ProfileStatPill[];
  activeTab: ProfileTabKey;
  onChangeTab: (tab: ProfileTabKey) => void;
  tabCounts: Partial<Record<ProfileTabKey, number | null>>;
  onWriteMessage: () => void;
  webTabIdPrefix?: string;
}

export function PublicProfileHeader({
  userId,
  fullName,
  profile,
  avatarError,
  onAvatarError,
  isOwnProfile,
  socials,
  peerReceived,
  earnedBadges,
  rank,
  statPills,
  activeTab,
  onChangeTab,
  tabCounts,
  onWriteMessage,
  webTabIdPrefix,
}: PublicProfileHeaderProps) {
  const locale = useLocaleRevision()
  const colors = useThemedColors();
  const [defaultCoverFailed, setDefaultCoverFailed] = useState(false);
  // `user/[id]` монтирует шапку после гидратации (загрузчик до `hydrationReady`),
  // узла нет в статическом HTML: `clientOnly` снимает нулевой кадр, иначе на 320
  // шапка рисовалась обычной и прыгала в узкую — CLS 0,189 (#2174).
  const { width, isPhone, isLargePhone } = useResponsive({ clientOnly: true });
  // Обложка и аватар — общий слой шапки профиля (#2141), паритет со своей шапкой.
  const layout = resolveProfileHeaderLayout(width);
  const styles = useMemo(() => createStyles(colors, layout), [colors, layout]);
  // Мобильная шапка: вторичные действия («Написать», «Наградить») — иконками,
  // чтобы ряд действий занимал одну строку, а не три (правка по UX-ревью 20.07).
  const compactActions = isPhoneLayout({ width, isPhone, isLargePhone });
  // Широкий экран: действия встают справа в строку имени, отдельного ряда по
  // центру нет — шапка ниже на ряд, и кнопки не висят посреди экрана при
  // левой раскладке имени. Порог — `largeTablet`: на 768 имени не хватает места.
  const inlineActions = !compactActions && width >= METRICS.breakpoints.largeTablet;

  const displayName = fullName || i18nT('profile:components.screens.profile.PublicProfileHeader.defaultUserName');
  // #2134: у заблокированного вами — только шапка и меню (чтобы разблокировать);
  // действия, контакты, счётчики и вкладки скрыты, контент экрана — PublicProfileBlockedState.
  const isBlockedView = !isOwnProfile && profile.is_blocked_by_me === true;
  const rating = profile.participant_rating;
  // Ранг — единственный первичный статус под именем (#847). Компактно: «Ур.5 · Эксперт».
  const rankTitle = rank ? achievementCatalogLabel(rank.title, locale) : null;
  const rankChipText = rank ? i18nT('profile:components.screens.profile.PublicProfileHeader.ur_value1_value2_8cacab38', { value1: rank.level, value2: rankTitle }) : null;
  const coverPhoto = profile.cover_photo
    ? optimizeImageUrl(profile.cover_photo, {
        width: 1024,
        quality: 70,
        fit: 'cover',
      }) ?? profile.cover_photo
    : null;

  const shareProfileUrl = /^[1-9][0-9]*$/.test(userId) && !isBlockedView
    ? buildCanonicalUrl(`/user/${userId}`) : null;
  const shareProfile = async () => {
    if (!shareProfileUrl) return;
    try {
      if (Platform.OS === 'web') {
        // Start clipboard access within the initiating press (Safari transient activation).
        if (!(await Clipboard.setStringAsync(shareProfileUrl))) throw new Error('Clipboard unavailable');
        void showToast({ type: 'success', text1: i18nT('sharedStatic:publicProfile.shareCopied') });
      } else {
        // The payload deliberately excludes profile metadata and contacts.
        await Share.share({ message: shareProfileUrl });
      }
    } catch {
      void showToast({ type: 'error', text1: i18nT('sharedStatic:publicProfile.shareFailed') });
    }
  };

  const actionButtons = (
    <>
      <SubscribeButton targetUserId={userId} size="sm" />
      {shareProfileUrl ? <IconButton
        icon={<Feather name="share-2" size={18} color={colors.primaryDark} />}
        label={i18nT('sharedStatic:publicProfile.share')}
        onPress={shareProfile}
        testID="public-profile-share"
      /> : null}
      {!isOwnProfile ? (
        compactActions ? (
          <IconButton
            icon={<Feather name="mail" size={18} color={colors.primaryDark} />}
            label={i18nT('profile:components.screens.profile.PublicProfileHeader.napisat_value1_1156a332', { value1: fullName || i18nT('profile:components.screens.profile.PublicProfileHeader.defaultUserReference') })}
            onPress={onWriteMessage}
            testID="public-profile-write-message"
          />
        ) : (
          <Button
            label={i18nT('profile:components.screens.profile.PublicProfileHeader.napisat_6e0d896e')}
            onPress={onWriteMessage}
            variant="secondary"
            size="sm"
            testID="public-profile-write-message"
            icon={<Feather name="mail" size={16} color={colors.primaryDark} />}
            accessibilityLabel={i18nT('profile:components.screens.profile.PublicProfileHeader.napisat_value1_1156a332', { value1: fullName || i18nT('profile:components.screens.profile.PublicProfileHeader.defaultUserReference') })}
          />
        )
      ) : null}
      {!isOwnProfile ? (
        <PeerBadgeGiveButton
          target="user"
          recipientId={userId}
          received={peerReceived}
          iconOnly={compactActions}
        />
      ) : null}
    </>
  );

  // Шире телефона соцсети и счётчики — один ряд (`summaryRow`): отдельные ряды
  // чипов давали лесенку из трёх строк под именем. На телефоне счётчики —
  // плиты во всю ширину, поэтому там контакты остаются своим рядом.
  const contacts = (
    <ProtectedContacts
      socials={socials}
      isOwnProfile={isOwnProfile}
      contactsHidden={profile.contacts_hidden}
      contactAccess={profile.contact_access}
      targetUserId={userId}
      inline={!compactActions}
    />
  );
  const safetyNoticeVisible = !isOwnProfile && socials.length > 0;

  return (
    <View style={styles.wrapper}>
      <View style={styles.cover}>
        {coverPhoto ? (
          <View style={styles.coverMediaLayer} pointerEvents="none">
            <ImageCardMedia
              src={coverPhoto}
              alt={i18nT('profile:components.screens.profile.PublicProfileHeader.oblozhka_profilya_bebc7e97')}
              height={layout.coverHeight}
              width="100%"
              borderRadius={0}
              fit="cover"
              blurBackground={false}
              priority="high"
            />
          </View>
        ) : !defaultCoverFailed ? (
          <View style={styles.coverMediaLayer} pointerEvents="none">
            <ImageCardMedia
              source={DEFAULT_COVER_SOURCE}
              alt={i18nT('profile:components.screens.profile.PublicProfileHeader.oblozhka_profilya_bebc7e97')}
              height={layout.coverHeight}
              width="100%"
              borderRadius={0}
              fit="cover"
              blurBackground={false}
              priority="high"
              onError={() => setDefaultCoverFailed(true)}
            />
          </View>
        ) : (
          <CoverTopoTexture height={layout.coverHeight} />
        )}
        <CoverScrim coverHeight={layout.coverHeight} />
        {!isOwnProfile && userId ? (
          <View style={styles.menuWrap} testID="public-profile-menu-wrap">
            <UserSafetyMenu
              targetUserId={userId}
              targetName={fullName || undefined}
              reportedByMe={profile.reported_by_me}
              isBlockedByMe={profile.is_blocked_by_me}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.identityRow}>
        <View style={styles.avatarRing}>
          <View style={styles.avatar}>
            {profile.avatar && !avatarError ? (
              <Image
                source={{
                  uri:
                    optimizeImageUrl(profile.avatar, {
                      width: 224,
                      quality: 70,
                      fit: 'cover',
                    }) ?? profile.avatar,
                }}
                style={styles.avatarImage}
                onError={onAvatarError}
              />
            ) : (
              <Text style={styles.avatarPlaceholder}>{getInitials(displayName)}</Text>
            )}
          </View>
        </View>
        <View style={styles.infoColumn}>
          <View style={styles.nameRow} testID="public-profile-name-row">
            <Text style={styles.userName} numberOfLines={2}>{displayName}</Text>
            {Platform.OS === 'web' && !isBlockedView && (
              <PublicationMedals key={userId} earned={earnedBadges} />
            )}
            {rankChipText ? (
              <View style={styles.rankChip} accessibilityRole="text" accessibilityLabel={i18nT('profile:components.screens.profile.PublicProfileHeader.uroven_value1_value2_509cab7b', { value1: rank?.level, value2: rankTitle })}>
                <Feather name="award" size={12} color={colors.primaryDark} />
                <Text style={styles.rankChipText} numberOfLines={1}>{rankChipText}</Text>
              </View>
            ) : null}
          </View>
          {rating && rating.count > 0 ? (
            <View style={styles.ratingRow}>
              <StarRating rating={rating.average} ratingCount={rating.count} size="small" showValue showCount testID="participant-rating-aggregate" />
              <Text style={styles.ratingLabel}>{i18nT('profile:components.screens.profile.PublicProfileHeader.kak_poputchik_cb66e518')}</Text>
            </View>
          ) : !rankChipText ? <Text style={styles.userSub}>{i18nT('profile:components.screens.profile.PublicProfileHeader.avtor_puteshestviy_bce7467f')}</Text> : null}
        </View>
        {inlineActions && !isBlockedView ? (
          <View style={styles.inlineActions}>{actionButtons}</View>
        ) : null}
      </View>

      {isBlockedView ? null : (
        <>
          {inlineActions ? null : <View style={styles.actionsRow}>{actionButtons}</View>}

          {/* Один и тот же родитель в обеих раскладках: при смене ширины через
              порог телефона ProtectedContacts не перемонтируется и не теряет
              статус отправленного запроса контактов. */}
          <View
            style={compactActions ? styles.contactsSection : styles.summaryRow}
            testID={compactActions ? undefined : 'public-profile-summary-row'}
          >
            {contacts}
            {compactActions ? null : <ProfileStatPills pills={statPills} embedded />}
          </View>

          {safetyNoticeVisible ? (
            <SafetyNotice
              storageKey="profile-contact-exchange"
              style={[styles.safetyNotice, !compactActions && styles.safetyNoticeAfterSummary]}
            />
          ) : null}

          {compactActions ? (
            <View style={styles.statsSection}>
              <ProfileStatPills pills={statPills} />
            </View>
          ) : null}

          <ProfileTabs
            activeTab={activeTab}
            onChangeTab={onChangeTab}
            counts={tabCounts}
            webTabIdPrefix={webTabIdPrefix}
            tabKeys={isOwnProfile ? ['travels', 'subscribers', 'subscriptions', 'overview'] : ['travels', 'overview']}
            fitContent
          />
        </>
      )}
    </View>
  );
}

const createStyles = (
  colors: ReturnType<typeof useThemedColors>,
  { coverHeight, avatarSize, avatarBorder, avatarOverlap }: ProfileHeaderLayout,
) =>
  StyleSheet.create({
    wrapper: {
      backgroundColor: colors.background,
    },
    cover: {
      height: coverHeight,
      backgroundColor: colors.surface,
      position: 'relative',
      overflow: 'hidden',
    },
    coverMediaLayer: {
      height: coverHeight,
      width: '100%',
      position: 'relative',
      zIndex: 0,
    },
    // Чип меню обязан лежать ВЫШЕ scrim'а (`CoverScrim`, zIndex 1). Без своего
    // zIndex он остаётся в auto-слое, и затемнение рисуется прямо по иконке
    // «ещё» — та самая тёмная клякса в углу обложки (#1670). В своём профиле ту
    // же роль играет `topActions` с zIndex 4.
    menuWrap: {
      position: 'absolute',
      top: DESIGN_TOKENS.spacing.xs,
      right: DESIGN_TOKENS.spacing.xs,
      zIndex: 2,
    },
    identityRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: DESIGN_TOKENS.spacing.sm,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      marginTop: -avatarOverlap,
    },
    avatarRing: {
      width: avatarSize + avatarBorder * 2,
      height: avatarSize + avatarBorder * 2,
      borderRadius: (avatarSize + avatarBorder * 2) / 2,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      ...Platform.select({
        ios: {
          shadowColor: '#000',
          shadowOpacity: 0.12,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
        },
        android: { elevation: 6 },
        default: {},
      }),
    },
    avatar: {
      width: avatarSize,
      height: avatarSize,
      borderRadius: avatarSize / 2,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    avatarImage: {
      width: avatarSize,
      height: avatarSize,
      borderRadius: avatarSize / 2,
      resizeMode: 'cover',
    },
    avatarPlaceholder: {
      fontSize: Math.round(avatarSize / 3),
      fontWeight: DESIGN_TOKENS.typography.weights.bold as any,
      color: colors.primaryText,
    },
    infoColumn: {
      flex: 1,
      minWidth: 0,
      paddingTop: avatarOverlap,
      gap: 3,
    },
    // Имя, медаль автора и уровень — один ряд; не поместившись (телефон),
    // чипы переносятся на следующую строку.
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      columnGap: DESIGN_TOKENS.spacing.xs,
      rowGap: DESIGN_TOKENS.spacing.xxs,
    },
    userName: {
      ...DESIGN_TOKENS.typography.scale.h2,
      color: colors.text,
      ...(Platform.OS === 'web' && { maxWidth: '100%' }),
    },
    userSub: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.textMuted,
    },
    rankChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: DESIGN_TOKENS.radii.pill,
      backgroundColor: colors.accentSoft,
    },
    rankChipText: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      fontWeight: DESIGN_TOKENS.typography.weights.bold as any,
      color: colors.text,
    },
    ratingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    ratingLabel: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.textMuted,
    },
    actionsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      flexWrap: 'wrap',
      marginTop: DESIGN_TOKENS.spacing.sm,
      gap: DESIGN_TOKENS.spacing.xs,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
    },
    inlineActions: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 0,
      gap: DESIGN_TOKENS.spacing.xs,
      // Ниже кромки обложки на `xs`: ровно по `avatarOverlap` кнопки липли к ней.
      paddingTop: avatarOverlap + DESIGN_TOKENS.spacing.xs,
    },
    // Ряд счётчиков вплотную лип к кнопкам (контакты пустые — `null`).
    statsSection: {
      marginTop: DESIGN_TOKENS.spacing.sm,
    },
    summaryRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: DESIGN_TOKENS.spacing.sm,
      rowGap: DESIGN_TOKENS.spacing.xs,
      marginTop: DESIGN_TOKENS.spacing.sm,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingBottom: DESIGN_TOKENS.spacing.sm,
    },
    // Контакты не full-bleed: карточка «Контакты скрыты»/чипы соцсетей раньше
    // прижимались к краям экрана (без бокового отступа, в отличие от соседей).
    // Вертикальный отступ живёт внутри ProtectedContacts — пустой гейт не
    // оставляет лишнего зазора.
    contactsSection: {
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
    },
    safetyNotice: {
      marginHorizontal: DESIGN_TOKENS.spacing.md,
      marginTop: DESIGN_TOKENS.spacing.sm,
    },
    // Под общим рядом: верхний зазор уже дал `summaryRow.paddingBottom`.
    safetyNoticeAfterSummary: {
      marginTop: 0,
      marginBottom: DESIGN_TOKENS.spacing.sm,
    },
  });
