import { StyleSheet, Text, View } from 'react-native';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import UploadProgressBar from '@/components/ui/UploadProgressBar';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { useTranslation } from '@/i18n/LocaleProvider';
import { formatInteger, formatNumber } from '@/i18n/format';
import { MAX_FILES } from './preview';
import type { useRouteAttachments } from './useRouteAttachments';

type Props = {
  queue: ReturnType<typeof useRouteAttachments>;
  canSend: boolean;
  onRefresh: () => void;
};

export default function RouteAttachmentQueue({ queue, canSend, onRefresh }: Props) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const { batch, cancel, upload } = queue;
  if (!batch) return null;
  const { rows, phase, progress = 0 } = batch;
  const sending = rows.find(row => row.status === 'sending');
  const confirm = phase === 'preview' && rows.some(row => row.status === 'ready');
  const unknown = phase === 'result' && rows.some(row => row.status === 'unknown');
  const labels = {
    unsupported: t('travel:components.travel.TravelRouteFilesPanel.podderzhivayutsya_tolko_fayly_gpx_i_kml_a0b1e816'),
    damaged: t('travel:components.travel.TravelRouteFilesPanel.damaged'),
    tooLarge: t('travel:components.travel.TravelRouteFilesPanel.tooLarge'),
    duplicate: t('travel:components.travel.TravelRouteFilesPanel.duplicate'),
    ready: '',
    sending: progress === 1 ? t('travel:components.travel.TravelRouteFilesPanel.waiting') :
      t('travel:components.travel.TravelRouteFilesPanel.zagruzka_bdbc46c9'),
    failed: t('travel:components.travel.TravelRouteFilesPanel.ne_udalos_zagruzit_fayl_marshruta_8385750e'),
    unknown: t('travel:components.travel.TravelRouteFilesPanel.unknown'),
    sent: t('travel:components.travel.TravelRouteFilesPanel.sent'),
    cancelled: t('travel:components.travel.TravelRouteFilesPanel.cancelled'),
  };

  return (
    <View style={styles.list}>
      {phase === 'reading' && <Text style={{ color: colors.text }} accessibilityLiveRegion="polite">
        {t('travel:components.travel.TravelRouteFilesPanel.reading')}
      </Text>}
      {phase === 'overflow' && <Text style={{ color: colors.danger }} accessibilityRole="alert">
        {t('travel:components.travel.TravelRouteFilesPanel.limits', { countLimit: MAX_FILES })}
      </Text>}
      {rows.map((row, index) => {
        const { summary, name, status } = row;
        const warning = status !== 'sending' && status !== 'sent';
        return (
          <View key={index} style={styles.entry}>
            <Text style={{ color: colors.text }} numberOfLines={2} ellipsizeMode="middle">{name}</Text>
            {summary && <Text style={{ color: colors.textMuted }}>
              {summary.format.toUpperCase()} · {summary.segments
                ? t('travel:components.travel.TravelRouteFilesPanel.track', {
                  points: formatInteger(summary.points), segments: formatInteger(summary.segments),
                  distance: formatNumber(summary.distanceKm, { maximumFractionDigits: 2 }),
                })
                : t('travel:components.travel.TravelRouteFilesPanel.pointsOnly', { points: formatInteger(summary.points) })}
            </Text>}
            {!!labels[status] && <Text accessibilityLiveRegion="polite"
              accessibilityLabel={name + ' — ' + labels[status]} style={{ color: warning ? colors.danger : colors.text }}>
              {labels[status]}
            </Text>}
            {phase === 'result' && status === 'failed' && (
              <Button variant="secondary" size="sm" label={t('sharedStatic:errors.retry')}
                accessibilityLabel={t('travel:components.travel.TravelRouteFilesPanel.retryFile', { name })}
                testID={`route-upload-retry-${index}`} disabled={!canSend} onPress={() => void upload(index)} />
            )}
          </View>
        );
      })}
      {sending && (
        <View accessible accessibilityRole="progressbar" accessibilityLabel={sending.name}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <UploadProgressBar progress={progress} />
          </View>
        </View>
      )}
      <ButtonGroup>
        <Button variant="secondary" testID="route-upload-cancel" onPress={cancel}
          label={phase === 'result' ? t('common:action.close') : t('travel:components.travel.TravelRouteFilesPanel.cancel')} />
        {confirm && <Button label={t('travel:components.travel.TravelRouteFilesPanel.attach')}
          testID="route-upload-confirm" onPress={() => void upload()} disabled={!canSend} />}
        {unknown && canSend && <Button variant="secondary" label={t('travel:components.travel.TravelRouteFilesPanel.refresh')}
          testID="route-upload-refresh" onPress={() => onRefresh()} />}
      </ButtonGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: DESIGN_TOKENS.spacing.sm, marginBottom: DESIGN_TOKENS.spacing.sm },
  entry: { gap: DESIGN_TOKENS.spacing.xs, minWidth: 0 },
});
