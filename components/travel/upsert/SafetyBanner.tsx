import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Button from '@/components/ui/Button';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import type { ThemedColors as Colors } from '@/hooks/useTheme';

const SafetyBanner = ({
  colors,
  icon,
  message,
  tone,
  action,
}: {
  colors: Colors;
  icon: React.ComponentProps<typeof Feather>['name'];
  message: string;
  tone: 'warning' | 'danger';
  action?: { label: string; onPress: () => void };
}) => {
  const isDanger = tone === 'danger';
  const foreground = isDanger ? colors.dangerDark : colors.warningDark;
  return (
    <View
      style={[
        stylesStatic.safetyBanner,
        {
          backgroundColor: isDanger ? colors.dangerSoft : colors.warningSoft,
          borderColor: isDanger ? colors.dangerLight : colors.warningLight,
        },
      ]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <Feather name={icon} size={18} color={foreground} />
      <Text style={[stylesStatic.safetyText, { color: foreground }]}>{message}</Text>
      {action ? (
        <Button
          label={action.label}
          accessibilityLabel={action.label}
          variant={isDanger ? 'danger-outline' : 'outline'}
          size="sm"
          onPress={action.onPress}
        />
      ) : null}
    </View>
  );
};

const stylesStatic = StyleSheet.create({
  safetyBanner: {
    minHeight: 48,
    paddingVertical: DESIGN_TOKENS.spacing.sm,
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: DESIGN_TOKENS.spacing.sm,
    borderBottomWidth: 1,
  },
  safetyText: {
    flex: 1,
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    fontWeight: '600',
  },
});

export default SafetyBanner;
