import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import DraftRecoveryDialog from '@/components/travel/DraftRecoveryDialog';
import SafetyBanner from '@/components/travel/upsert/SafetyBanner';
import type { UpsertTravelController } from '@/components/travel/upsert/useUpsertTravelController';
import { COPY_FIELDS, type DraftText } from '@/components/travel/upsert/draftTextCopy';
import { chooseDraftText, saveDraftText } from '@/components/travel/upsert/draftTextFile';
import ActionListSheet from '@/components/ui/ActionListSheet';
import BottomSheet from '@/components/ui/BottomSheet';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import IconButton from '@/components/ui/IconButton';
import { SelectionGroup } from '@/components/ui/SelectionGroup';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useTranslation } from '@/i18n/LocaleProvider';
import { getAuthSessionGeneration } from '@/stores/authStore';
import { getSessionWriteMark } from '@/utils/authTokenStore';
import { isAuthTransitionBlocked } from '@/utils/authTransition';

type Props = {
  draft: UpsertTravelController['draftRecovery'];
  colors: UpsertTravelController['colors'];
};

export default function DraftControls(props: Props) {
  const generation = getAuthSessionGeneration();
  const mark = getSessionWriteMark();
  return <ActiveDraftControls key={`${generation}:${mark}`} {...props} generation={generation} mark={mark} />;
}

function ActiveDraftControls({ draft, colors, generation, mark }: Props & { generation: number; mark: number }) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState(false);
  const [failure, setFailure] = useState<'import' | 'export' | null>(null);
  const [preview, setPreview] = useState<DraftText | null>(null);
  const busy = useRef(false);
  const current = () => draft.isCurrent() && !isAuthTransitionBlocked() &&
    generation === getAuthSessionGeneration() && mark === getSessionWriteMark();

  const transfer = async (direction: 'import' | 'export') => {
    if (!current() || busy.current) return;
    busy.current = true;
    setFailure(null);
    try {
      if (direction === 'export') {
        const text = draft.exportText();
        if (!text) throw new Error('No current draft');
        await saveDraftText(text, current);
      } else {
        const fields = await chooseDraftText(current);
        if (fields && current()) setPreview(fields);
      }
    } catch {
      if (current()) setFailure(direction);
    } finally {
      busy.current = false;
    }
  };

  const labels = {
    name: t('travel:components.travel.ContentUpsertSection.nazvanie_d756dec3'),
    description: t('travel:components.travel.ContentUpsertSection.opisanie_cdbe94cb'),
    meta_description: t('travel:components.travel.PublishSeoCard.title'),
    plus: t('travel:components.travel.ContentUpsertSection.plyusy_7e8ecd01'),
    minus: t('travel:components.travel.ContentUpsertSection.minusy_9b37a35a'),
    recommendation: t('travel:components.travel.ContentUpsertSection.rekomendatsii_566f7fca'),
  };
  const cancel = () => setPreview(null);
  const title = t('travel:components.travel.DraftRecoveryDialog.settings');
  return (
    <>
      {draft.hasPendingDraft && <DraftRecoveryDialog
        visible
        draftTimestamp={draft.draftTimestamp}
        retentionDays={draft.retentionDays}
        onRecover={draft.recoverDraft}
        onDiscard={draft.dismissDraft}
        isRecovering={draft.isRecovering}
        recoveryFailed={draft.recoveryFailed}
      />}
      {draft.localSaveError && (
        <SafetyBanner
          colors={colors}
          icon="hard-drive"
          tone="warning"
          message={t('travel:components.travel.upsert.UpsertTravelView.localDraftSaveFailed')}
          action={{ label: t('travel:components.travel.DraftRecoveryDialog.download'), onPress: () => void transfer('export') }}
        />
      )}
      <View style={styles.row}>
        {failure || (draft.recoveryFailed && !draft.hasPendingDraft) ? (
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.dangerDark }]}>
            {failure === 'export' ? t('travel:components.travel.DraftRecoveryDialog.exportFailed')
              : failure === 'import' ? t('travel:components.travel.DraftRecoveryDialog.importFailed')
              : t('travel:components.travel.DraftRecoveryDialog.unavailable')}
          </Text>
        ) : null}
        <IconButton
          label={title}
          size="sm"
          icon={<Feather name="hard-drive" size={20} color={colors.text} />}
          onPress={() => setSettings(true)}
        />
      </View>
      <ActionListSheet
        visible={settings}
        onClose={() => setSettings(false)}
        title={title}
        actions={[{
          key: 'restore',
          icon: 'upload',
          label: t('travel:components.travel.DraftRecoveryDialog.choose'),
          onPress: () => void transfer('import'),
        }]}
      >
        <Text style={{ color: colors.text }}>{t('travel:components.travel.DraftRecoveryDialog.retention')}</Text>
        <SelectionGroup<1 | 7>
          value={draft.retentionDays}
          onChange={draft.changeRetention}
          options={[
            { value: 1, label: t('travel:components.travel.DraftRecoveryDialog.day') },
            { value: 7, label: t('travel:components.travel.DraftRecoveryDialog.week') },
          ]}
        />
        {draft.retentionFailed && <Text accessibilityRole="alert" style={{ color: colors.dangerDark }}>
          {t('travel:components.travel.DraftRecoveryDialog.retentionFailed')}
        </Text>}
      </ActionListSheet>
      {preview && <BottomSheet
        visible
        title={t('travel:components.travel.DraftRecoveryDialog.preview')}
        onClose={cancel}
        footer={<ButtonGroup align="end">
          <Button variant="outline" label={t('common:action.cancel')} onPress={cancel} />
          <Button label={t('travel:components.travel.DraftRecoveryDialog.apply')} onPress={() => {
            if (current()) draft.applyText(preview);
            cancel();
          }} />
        </ButtonGroup>}
      >
        {COPY_FIELDS.map(key => preview[key] && (
          <View key={key} style={styles.field}>
            <Text style={[styles.label, { color: colors.text }]}>{labels[key]}</Text>
            <Text selectable style={{ color: colors.text }}>{preview[key]}</Text>
          </View>
        ))}
      </BottomSheet>}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: DESIGN_TOKENS.spacing.sm },
  error: { flex: 1 },
  field: { marginVertical: DESIGN_TOKENS.spacing.sm },
  label: { fontWeight: '700' },
});
