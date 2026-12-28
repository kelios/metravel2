import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Modal } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { DESIGN_TOKENS, NATIVE_SHADOW_COLOR } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { formatDateTime } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { DRAFT_DAY_MS, type DraftRetention } from '@/utils/draftJournal'


interface DraftRecoveryDialogProps {
  visible: boolean;
  draftTimestamp: number | null;
  onRecover: () => void;
  onDiscard: () => void;
  isRecovering?: boolean;
  recoveryFailed?: boolean;
  retentionDays?: DraftRetention;
}

export function DraftRecoveryDialog({
  visible,
  draftTimestamp,
  onRecover,
  onDiscard,
  isRecovering = false,
  retentionDays = 1,
  recoveryFailed = false,
}: DraftRecoveryDialogProps) {
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const formattedTime = draftTimestamp ? formatDateTime(draftTimestamp)
    : t('travel:components.travel.DraftRecoveryDialog.neizvestnoe_vremya_38b61a26');

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      // Android hardware Back must not silently delete the only recoverable copy.
      onRequestClose={() => undefined}
    >
      <View style={styles.overlay}>
        <View
          style={styles.dialog}
          accessibilityRole="alert"
          accessibilityLabel={t('travel:components.travel.DraftRecoveryDialog.nayden_lokalnyy_chernovik_0dd4d86c')}
        >
          <View style={styles.iconContainer}>
            <Feather name="edit-3" size={30} color={colors.primaryDark} />
          </View>

          <Text style={styles.title}>{t('travel:components.travel.DraftRecoveryDialog.est_nesohranennye_izmeneniya_b2189b41')}</Text>
          <Text style={styles.message}>
            {t('travel:components.travel.DraftRecoveryDialog.found', { date: formattedTime })}</Text>

          <View style={styles.note}>
            <Feather name="info" size={16} color={colors.primaryDark} />
            <Text style={styles.noteText}>
              {confirming ? t('travel:components.travel.DraftRecoveryDialog.confirm')
                : draftTimestamp && t('travel:components.travel.DraftRecoveryDialog.expires', {
                  date: formatDateTime(draftTimestamp + retentionDays * DRAFT_DAY_MS),
                })}
            </Text>
          </View>
          {recoveryFailed && <Text accessibilityRole="alert" style={[styles.message, { color: colors.dangerDark }]}>
            {t('travel:components.travel.DraftRecoveryDialog.failed')}
          </Text>}

          <ButtonGroup align="end">
            <Button
              label={confirming ? t('common:action.cancel') : t('common:action.delete')}
              variant={confirming ? 'outline' : 'danger-outline'}
              onPress={() => setConfirming(!confirming)}
              accessibilityLabel={confirming ? t('common:action.cancel') : t('travel:components.travel.DraftRecoveryDialog.discard')}
              disabled={isRecovering}
            />
            <Button
              label={confirming ? t('common:action.delete') : t('travel:components.travel.DraftRecoveryDialog.restore')}
              variant={confirming ? 'danger' : 'primary'}
              onPress={confirming ? onDiscard : onRecover}
              accessibilityLabel={confirming ? t('common:action.delete') : isRecovering
                ? t('travel:components.travel.DraftRecoveryDialog.vosstanovlenie_9af70ff1')
                : t('travel:components.travel.DraftRecoveryDialog.prodolzhit_s_lokalnogo_chernovika_4e5e67fc')}
              loading={isRecovering}
            />
          </ButtonGroup>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: 'center',
      alignItems: 'center',
      padding: DESIGN_TOKENS.spacing.md,
    },
    dialog: {
      backgroundColor: colors.surface,
      borderRadius: DESIGN_TOKENS.radii.lg,
      padding: DESIGN_TOKENS.spacing.lg,
      maxWidth: 460,
      width: '100%',
      alignItems: 'center',
      shadowColor: NATIVE_SHADOW_COLOR,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.15,
      shadowRadius: 12,
      elevation: 8,
    },
    iconContainer: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: colors.primarySoft,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: DESIGN_TOKENS.spacing.md,
    },
    title: {
      fontSize: DESIGN_TOKENS.typography.sizes.lg,
      fontWeight: '700',
      color: colors.text,
      textAlign: 'center',
      marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    message: {
      fontSize: DESIGN_TOKENS.typography.sizes.md,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 22,
      marginBottom: DESIGN_TOKENS.spacing.md,
    },
    note: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: DESIGN_TOKENS.spacing.xs,
      padding: DESIGN_TOKENS.spacing.sm,
      borderRadius: DESIGN_TOKENS.radii.md,
      backgroundColor: colors.primarySoft,
      marginBottom: DESIGN_TOKENS.spacing.lg,
    },
    noteText: {
      flex: 1,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.text,
      lineHeight: 20,
    },
  });

export default React.memo(DraftRecoveryDialog);
