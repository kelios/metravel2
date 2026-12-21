import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { ProfileCompleteness } from '@/components/profile/ProfileCompleteness';
import RankProgressCard from '@/components/profile/RankProgressCard';
import { AdventProgressCard } from '@/components/profile/profileDeferredCards';
import ProfileFirstStepsCard from '@/components/profile/ProfileFirstStepsCard';
import ProfileSectionHeader from '@/components/profile/ProfileSectionHeader';
import GamePassportSlot from '@/components/games/passport/GamePassportSlot';
import AwardsHub from '@/components/achievements/AwardsHub';
import GamificationOnboarding from '@/components/achievements/GamificationOnboarding';
import PlaceFirstBadgesSection from '@/components/achievements/PlaceFirstBadgesSection';
import ProfileQuestCollections from '@/components/profile/ProfileQuestCollections';
import ProfileCompletedQuests from '@/components/profile/ProfileCompletedQuests';
import { ProfileSectionsHub } from '@/components/screens/profile/ProfileSectionsHub';
import { getAdventNow, isAdventCampaignWindow } from '@/constants/advent';
import { useMyAchievements } from '@/hooks/useAchievementsApi';
import { useLocalCalendarDate } from '@/hooks/useLocalCalendarDate';
import { useSeedGamificationFromAchievements } from '@/hooks/useGamification';
import { translate as i18nT } from '@/i18n'


interface ProfileOverviewTabProps {
  userProp: { name: string; email: string; avatar?: string | null; hasDisplayName: boolean };
  profile: Parameters<typeof ProfileCompleteness>[0]['profile'];
  /** Подтверждённое число; `null` — загрузка или сбой, а не ноль маршрутов. */
  travelsCount: number | null;
  userId?: string | number | null;
  onCreateRoute: () => void;
  onStartQuest: () => void;
}

export function ProfileOverviewTab({
  userProp,
  profile,
  travelsCount,
  userId,
  onCreateRoute,
  onStartQuest,
}: ProfileOverviewTabProps) {
  // Засеваем кэши персонажа/прогрессии из консолидированного /achievements/me/,
  // чтобы вкладка «Ваш путь» рендерилась сразу, без двух медленных запросов (#588).
  useSeedGamificationFromAchievements(true);
  const { data: achievements } = useMyAchievements();
  const [awardsTab, setAwardsTab] = useState<{ key: 'all'; token: number } | null>(null);
  const tokenRef = useRef(0);
  // #2866: карточка адвента — только в окне кампании и после монтирования, чтобы
  // первый клиентский рендер не зависел от даты; на web её чанк грузится лениво.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const adventNow = useLocalCalendarDate({ readNow: getAdventNow });
  const adventActive = mounted && isAdventCampaignWindow(adventNow);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          gap: DESIGN_TOKENS.spacing.md,
          paddingBottom: DESIGN_TOKENS.spacing.md,
        },
      }),
    []
  );

  const openAwardsDetails = () => {
    tokenRef.current += 1;
    setAwardsTab({ key: 'all', token: tokenRef.current });
  };

  return (
    <View style={styles.wrap}>
      <GamificationOnboarding />
      <RankProgressCard rank={achievements?.rank} onPress={openAwardsDetails} />
      {adventActive ? (
        <Suspense fallback={null}>
          <AdventProgressCard />
        </Suspense>
      ) : null}
      <ProfileFirstStepsCard
        travelsCount={travelsCount}
        rank={achievements?.rank}
        onCreateRoute={onCreateRoute}
        onStartQuest={onStartQuest}
      />
      <ProfileSectionHeader
        title={i18nT('profile:components.screens.profile.ProfileOverviewTab.nagrady_i_progress_16a7fb6d')}
        subtitle={i18nT('profile:components.screens.profile.ProfileOverviewTab.uroven_znachki_i_dostizheniya_fe5cfa32')}
      />
      <AwardsHub requestedTab={awardsTab} />
      <GamePassportSlot />
      <PlaceFirstBadgesSection />
      <ProfileQuestCollections />
      <ProfileCompletedQuests />
      <ProfileSectionHeader
        title={i18nT('profile:components.screens.profile.ProfileOverviewTab.profil_e4ad6f7a')}
        subtitle={i18nT('profile:components.screens.profile.ProfileOverviewTab.zapolnite_profil_chtoby_otkryt_bolshe_vozmoz_b09cb91a')}
      />
      <ProfileCompleteness user={userProp} profile={profile} travelsCount={travelsCount} />
      <ProfileSectionsHub userId={userId} />
    </View>
  );
}
