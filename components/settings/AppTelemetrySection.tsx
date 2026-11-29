import { useEffect } from 'react';
import { View, Text } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { Toggle } from '@/components/ui/Toggle';
import type { useThemedColors } from '@/hooks/useTheme';
import type { createSettingsStyles } from '@/components/screens/settings/settings.styles';
import { translate as i18nT } from '@/i18n';
import { useAppTelemetryConsent } from '@/hooks/useAppTelemetryConsent';
import { setAppTelemetryEnabled } from '@/utils/appTelemetry';
// Регистрирует очистку очереди событий на тот же выключатель, что и падения.
import { installAppEventTelemetry } from '@/utils/appEventTelemetry';

type Colors = ReturnType<typeof useThemedColors>;
type Styles = ReturnType<typeof createSettingsStyles>;

interface AppTelemetrySectionProps {
  styles: Styles;
  colors: Colors;
}

export default function AppTelemetrySection({ styles, colors }: AppTelemetrySectionProps) {
  // Тот же выбор, что в запросе при запуске: «не спрошено» показывается выключенным.
  const consent = useAppTelemetryConsent();
  const title = i18nT('common:appTelemetry.improveTitle');

  useEffect(() => {
    installAppEventTelemetry();
  }, []);

  return (
    <View style={styles.card}>
      <View style={styles.settingRow}>
        <View style={styles.settingTextBlock}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Feather name="activity" size={16} color={colors.primaryDark} />
            <Text style={styles.settingTitle}>{title}</Text>
          </View>
          <Text style={styles.settingMeta}>{i18nT('common:appTelemetry.improveDescription')}</Text>
        </View>
        <Toggle
          value={consent === 'granted'}
          disabled={consent === null}
          testID="app-telemetry-toggle"
          accessibilityLabel={title}
          onValueChange={(next) => {
            void setAppTelemetryEnabled(next);
          }}
        />
      </View>
    </View>
  );
}
