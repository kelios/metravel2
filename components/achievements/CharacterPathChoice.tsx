import { memo, useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { useChooseCharacterPath } from '@/hooks/useGamification';
import { ProgressionAnimalMedallion } from '@/components/achievements/GamificationIcons';
import type { CharacterPathOption } from '@/api/gamification';
import { translate as i18nT } from '@/i18n'


interface Props {
  options: CharacterPathOption[];
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Выбор пути развития персонажа после достижения уровня
 * (Картограф/Разведчик/Фотоохотник). FE-path-choice.
 */
function CharacterPathChoice({ options, testID, style }: Props) {
  const colors = useThemedColors();
  const { mutate, isPending, variables } = useChooseCharacterPath();
  const styles = useMemo(() => getStyles(colors), [colors]);

  // Keep the domain's locked branches visible with their actual disabled state.
  if (options.length === 0) return null;

  return (
    <View style={[styles.wrap, style]} testID={testID}>
      <View style={styles.titleRow}>
        <Feather name="git-branch" size={16} color={colors.primaryDark} />
        <Text style={styles.title}>{i18nT('achievements:components.achievements.CharacterPathChoice.vyberite_put_razvitiya_816f081c')}</Text>
      </View>

      <View style={styles.options}>
        {options.map((opt) => {
          const pending = isPending && variables?.pathSlug === opt.slug;
          const disabled = isPending || !opt.canSelect;
          const level = /^Unlocks at level (\d+)$/.exec(opt.lockedReason ?? '')?.[1];
          const locked = opt.canSelect ? '' : level
            ? i18nT('common:achievementPath.unlockLevel', { level })
            : i18nT('common:achievementPath.locked');
          return (
            <Pressable
              key={opt.slug}
              style={[styles.option, disabled && styles.optionPending]}
              disabled={disabled}
              onPress={() => { if (!disabled) mutate({ pathSlug: opt.slug }); }}
              accessibilityState={{ disabled, busy: Boolean(pending) }}
              accessibilityHint={locked || undefined}
              testID={`character-path-${opt.slug}`}
              accessibilityRole="button"
              accessibilityLabel={i18nT('achievements:components.achievements.CharacterPathChoice.vybrat_put_value1_value2_e51e700a', { value1: opt.name, value2: opt.description })}
            >
              <ProgressionAnimalMedallion slug={opt.slug} size={40} />
              <View style={styles.optionBody}>
                <Text style={styles.optionName}>{opt.name}</Text>
                <Text style={styles.optionDesc}>{opt.description}</Text>
                {locked ? <Text style={styles.optionDesc}>{locked}</Text> : null}
              </View>
              <Feather
                name={pending ? 'loader' : !opt.canSelect ? 'lock' : 'chevron-right'}
                size={18}
                color={colors.primaryDark}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const getStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    wrap: {
      gap: DESIGN_TOKENS.spacing.sm,
      backgroundColor: colors.primarySoft,
      borderRadius: DESIGN_TOKENS.radii.lg,
      padding: DESIGN_TOKENS.spacing.md,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    title: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '800',
      color: colors.text,
    },
    options: { gap: DESIGN_TOKENS.spacing.sm },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      backgroundColor: colors.surface,
      borderRadius: DESIGN_TOKENS.radii.lg,
      padding: DESIGN_TOKENS.spacing.sm,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    optionPending: { opacity: 0.6 },
    optionBody: { flex: 1, minWidth: 0, gap: 2 },
    optionName: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '700',
      color: colors.text,
    },
    optionDesc: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.textMuted,
      lineHeight: 16,
    },
  });

export default memo(CharacterPathChoice);
