import { memo, useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
} from 'react-native';

import BottomSheet from '@/components/ui/BottomSheet'
import KeyboardFormScrollView from '@/components/ui/KeyboardFormScrollView'

import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import type { Badge, MyAchievements } from '@/api/achievements';
import RankBar from '@/components/achievements/RankBar';
import type { BadgeGridItem } from '@/components/achievements/BadgeGrid';
import BadgeGalleryContent, { type CategoryGroup } from '@/components/achievements/BadgeGalleryContent';
import BadgeDetailSheet from '@/components/achievements/BadgeDetailSheet'
import { deriveBadgeDetails } from '@/components/achievements/badgeDetailIndex'
import { translate as i18nT } from '@/i18n'


interface Props {
  visible: boolean;
  onClose: () => void;
  data: MyAchievements;
  /** Ник владельца для share-карточки достижения. */
  ownerName?: string;
}

export function groupByCategory(data: MyAchievements): CategoryGroup[] {
  const order: string[] = [];
  const map = new Map<string, CategoryGroup>();

  const push = (item: BadgeGridItem) => {
    const slug = item.badge.categorySlug;
    if (!map.has(slug)) {
      order.push(slug);
      map.set(slug, { slug, name: item.badge.categoryName, items: [] });
    }
    map.get(slug)!.items.push(item);
  };

  data.earned.forEach((ub) => push({ badge: ub.badge, earned: true }));
  data.locked.forEach((p) =>
    push({ badge: p.badge, earned: false, progress: { current: p.current, threshold: p.threshold } }),
  );

  return order.map((slug) => map.get(slug)!);
}

function AchievementsGalleryModal({ visible, onClose, data, ownerName }: Props) {
  const colors = useThemedColors();
  const groups = useMemo(() => groupByCategory(data), [data]);
  const [selectedBadgeId, setSelectedBadgeId] = useState<number | null>(null);

  const detailByBadgeId = useMemo(() => deriveBadgeDetails(data), [data]);
  const detail = selectedBadgeId == null ? null : detailByBadgeId.get(selectedBadgeId) ?? null;

  const openDetail = (badge: Badge) => {
    if (detailByBadgeId.has(badge.id)) setSelectedBadgeId(badge.id);
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        subheading: {
          fontSize: DESIGN_TOKENS.typography.sizes.sm,
          lineHeight: 18,
          color: colors.textMuted,
          marginBottom: DESIGN_TOKENS.spacing.md,
        },
        rankBlock: {
          backgroundColor: colors.surface,
          borderRadius: DESIGN_TOKENS.radii.lg,
          padding: DESIGN_TOKENS.spacing.md,
          marginBottom: DESIGN_TOKENS.spacing.lg,
          borderWidth: 1,
          borderColor: colors.borderLight,
        },
        footerSpace: { height: DESIGN_TOKENS.spacing.xxl },
      }),
    [colors],
  );

  return (
    <BottomSheet
      ownScroll
      keyboardAware
      visible={visible}
      onClose={onClose}
      title={i18nT('achievements:components.achievements.AchievementsGalleryModal.dostizheniya_b8ede63f')}
      panelStyle={{ maxHeight: '90%' }}
      modalContent={
        <BadgeDetailSheet
          visible={visible && detail !== null}
          onClose={() => setSelectedBadgeId(null)}
          detail={detail}
          ownerName={ownerName}
        />
      }
    >
      <KeyboardFormScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.rankBlock}>
          <RankBar rank={data.rank} />
        </View>

        <Text style={styles.subheading}>
          {i18nT('achievements:components.achievements.AchievementsGalleryModal.znachki_za_konkretnye_dostizheniya_sgruppiro_b9824e2b')}</Text>

        <BadgeGalleryContent groups={groups} onBadgePress={openDetail} />
        <View style={styles.footerSpace} />
      </KeyboardFormScrollView>
    </BottomSheet>
  );
}

export default memo(AchievementsGalleryModal);
