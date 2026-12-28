import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { userPointDetailsStore } from './userPointDetailsStore';
import { Platform, View, Text, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { scopedUserPointImport } from '@/api/userPointImportScoped';
import { canConfirmScopedImport, InvalidScopedImportReceipt, type ScopedImportPointsResult, type ScopedImportPreviewResult } from '@/api/pointImportCodec';
import { isExpectedOwnerMismatch } from '@/api/expectedOwnerRequest';
import { useSavedPointsOwnerScope } from '@/hooks/useSavedPointsCollection';
import { getAuthSessionGeneration } from '@/stores/authStore';
import { getAuthTransitionRevision, subscribeAuthTransition } from '@/utils/authTransition';
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore';
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { importReport, issueLine, saveImportReport } from './pointImportReport';
import { formatInteger } from '@/i18n/format';
import { queryKeys } from '@/api/queryKeys';
import type { ImportPreviewPoint } from '@/types/userPoints';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { translate as i18nT, translatePlural, type TranslationKey } from '@/i18n'


type ImportStep = 'intro' | 'preview' | 'progress' | 'complete';
// The wizard's existing user intent is merge, not a server-selected policy.
const REQUESTED_IMPORT_POLICY = 'merge';

const PREVIEW_STATUS_LABEL_KEYS: Record<string, TranslationKey> = {
  visited: 'map:components.UserPoints.ImportWizard.posescheno_95b24d76',
  want_to_visit: 'map:components.UserPoints.ImportWizard.hochu_posetit_8b29ed38',
  planning: 'map:components.UserPoints.ImportWizard.planiruyu_80ecf688',
  planned: 'map:components.UserPoints.ImportWizard.planiruyu_80ecf688',
  archived: 'map:components.UserPoints.ImportWizard.arhiv_e18e1d5c',
};

type WizardProps = { onComplete: () => void; onCancel: () => void };

export const ImportWizard = (props: WizardProps) => {
  const owner = useQueryOwner();
  const mark = useSyncExternalStore(subscribeSessionWriteMark, getSessionWriteMark, getSessionWriteMark);
  useSyncExternalStore(subscribeAuthTransition, getAuthTransitionRevision, getAuthTransitionRevision);
  const scope = useSavedPointsOwnerScope(owner);
  if (!scope?.isCurrent()) return <Button label={i18nT('common:action.cancel')} onPress={props.onCancel} />;
  return <SessionImportWizard key={[owner, getAuthSessionGeneration(), mark].join('/')} {...props} scope={scope} />;
};

type Selection = { file: DocumentPicker.DocumentPickerAsset; preview: ScopedImportPreviewResult; token: number };

const SessionImportWizard = ({ onComplete, onCancel, scope }: WizardProps & { scope: SettingsOwnerScope }) => {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<ImportStep>('intro');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportFailed, setReportFailed] = useState(false);
  const [importResult, setImportResult] = useState<ScopedImportPointsResult | null>(null);
  const colors = useThemedColors();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const tokenRef = useRef(0);
  const busy = useRef(false);
  const submitted = useRef(false);
  const mounted = useRef(false);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const preview = selection?.preview;
  const previewPoints = preview?.points ?? [];
  const previewLines = React.useMemo(() => preview?.summary.errors.map(issueLine) ?? [], [preview]);
  const report = React.useMemo(() => importResult && preview ? importReport(
    canConfirmScopedImport(importResult, preview) ? importResult : { ...importResult, receiptConfirmed: false, skippedDuplicates: null },
    preview,
  ) : null, [importResult, preview]);
  const current = (token: number) => mounted.current && scope.isCurrent() && tokenRef.current === token;
  const assertCurrent = (token: number) => () => {
    if (!current(token)) throw Object.assign(new Error(), { name: 'AbortError' });
  };
  const canImport = preview && preview.receiptConfirmed && preview.dedupePolicy === REQUESTED_IMPORT_POLICY && previewPoints.length > 0 &&
    preview.summary.valid === previewPoints.length && preview.summary.totalParsed !== null &&
    preview.summary.totalParsed === previewPoints.length + preview.summary.errors.length;

  const reset = () => {
    if (!selection || busy.current || submitted.current || !current(selection.token)) return;
    tokenRef.current++;
    setSelection(null);
    setImportResult(null);
    setError(null);
    setReportFailed(false);
    setStep('intro');
  };

  const pickDocument = async () => {
    if (busy.current || submitted.current || !mounted.current || !scope.isCurrent()) return;
    busy.current = true;
    const token = ++tokenRef.current;
    let picked = false;
    setIsLoading(true);
    setError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/json',
          'application/geo+json',
          'application/gpx+xml',
          'application/vnd.google-earth.kml+xml',
          'application/vnd.google-earth.kmz',
        ],
        copyToCacheDirectory: true,
      });
      if (!current(token) || result.canceled || !result.assets?.[0]) return;
      const file = result.assets[0];
      picked = true;
      const preview = await scopedUserPointImport.previewImport(file, { owner: scope.owner, dedupePolicy: REQUESTED_IMPORT_POLICY, assertCurrent: assertCurrent(token) });
      if (!current(token)) return;
      setSelection({ file, preview, token });
      setStep('preview');
    } catch (err) {
      if (!current(token)) return;
      const fallback = picked
        ? i18nT('map:components.UserPoints.ImportWizard.ne_udalos_razobrat_fayl_podderzhivayutsya_km_4d0757b1')
        : i18nT('map:components.UserPoints.ImportWizard.oshibka_vybora_fayla_e55310c2');
      // A scoped server refusal has no proven private receipt. Never show its raw body.
      setError(!picked && err instanceof Error && err.message ? err.message : fallback);
    } finally {
      if (current(token)) {
        busy.current = false;
        setIsLoading(false);
      }
    }
  };

  const handleImport = async () => {
    if (!selection || !canImport || !preview?.dedupePolicy || !current(selection.token) || busy.current || submitted.current) return;
    submitted.current = true;
    const { token, file } = selection;
    setStep('progress');
    setError(null);
    setReportFailed(false);
    try {
      const result = await scopedUserPointImport.importPoints(file, {
        owner: scope.owner, dedupePolicy: REQUESTED_IMPORT_POLICY, assertCurrent: assertCurrent(token),
      });
      if (!current(token)) return;
      setImportResult(result);
      if (!canConfirmScopedImport(result, preview)) {
        setError(i18nT('map:components.UserPoints.ImportWizard.unconfirmed'));
      }
    } catch (err) {
      if (!current(token)) return;
      setError(i18nT('map:components.UserPoints.ImportWizard.unconfirmed'));
      if (isExpectedOwnerMismatch(err) || err instanceof InvalidScopedImportReceipt) {
        // The current local scope cannot prove the response's principal/phase.
        // Retire selection and old diagnostics, and do not trigger private reads.
        tokenRef.current++;
        setSelection(null);
        setImportResult(null);
        setStep('complete');
        return;
      }
    }
    // A lost response or a failed cache refresh is not proof the write failed.
    setStep('complete');
    await queryClient.invalidateQueries({ queryKey: queryKeys.userPointsAll(scope.owner) }).catch(() => undefined);
    // Done retires UI callbacks, but the committed merge still affects the
    // owner's details and searches. Only a session change retires that work.
    if (!scope.isCurrent()) return;
    userPointDetailsStore.clear();
    await queryClient.invalidateQueries({ queryKey: queryKeys.userPointsSearchAll(scope.owner) }).catch(() => undefined);
  };

  const saveReport = async (lines: string[], fromCommit: boolean) => {
    if (!selection || !lines.length || busy.current || !current(selection.token) || submitted.current !== fromCommit) return;
    // A retained preview callback must not export its old report after the
    // file moves to commit, even if the owner/selection token is unchanged.
    const active = () => current(selection.token) && submitted.current === fromCommit;
    busy.current = true;
    setIsLoading(true);
    const saved = await saveImportReport(lines, active).catch(() => false);
    if (!active()) return;
    setReportFailed(!saved);
    busy.current = false;
    setIsLoading(false);
  };

  const renderIntro = () => (
    <View style={styles.stepContainer}>
      <Text style={styles.title}>{i18nT('map:components.UserPoints.ImportWizard.import_tochek_0a76b9d2')}</Text>
      <Text style={styles.subtitle}>
        {i18nT('map:components.UserPoints.ImportWizard.podderzhivaemye_formaty_eec72024', { value1: 'KML, KMZ, GPX, GeoJSON, JSON (Google Takeout)' })}</Text>

      <ButtonGroup>
        <Button label={i18nT('common:action.cancel')} onPress={() => { tokenRef.current++; onCancel(); }} variant="ghost" />
        <Button
          label={isLoading ? i18nT('map:components.UserPoints.ImportWizard.otkryvaem_3cd3b931') : i18nT('map:components.UserPoints.ImportWizard.import_tochek_0a76b9d2')}
          onPress={pickDocument}
          disabled={isLoading}
        />
      </ButtonGroup>

      {isLoading && <ActivityIndicator size="large" style={styles.loader} />}
      {!!error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );

  const renderPreviewDetails = (point: ImportPreviewPoint) => {
    const statusLabelKey = PREVIEW_STATUS_LABEL_KEYS[point.status];
    const statusLabel = statusLabelKey ? i18nT(statusLabelKey) : point.status;
    const category = point.categoryIds.length > 0 ? point.categoryIds.join(', ') : '';
    return [category, statusLabel].filter(Boolean).join(' • ');
  };

  const renderPreview = () => (
    <View style={styles.stepContainer}>
      <Text style={styles.title}>{i18nT('map:components.UserPoints.ImportWizard.predprosmotr_dannyh_2ffa6e9f')}</Text>
      <Text style={styles.subtitle}>
        {preview?.source
          ? i18nT('map:components.UserPoints.ImportWizard.pointsFoundWithFormat', { value1: previewPoints.length, value2: preview.source })
          : i18nT('map:components.UserPoints.ImportWizard.pointsFound', { value1: previewPoints.length })}
      </Text>

      {selection && <Text style={styles.subtitle}>{i18nT('map:components.UserPoints.ImportWizard.vybran_eb1f6ef5', { value1: selection.file.name })}</Text>}
      <View style={styles.previewList}>
        {previewPoints.slice(0, 10).map((point, index) => (
          <View key={index} style={styles.previewItem}>
            <Text style={styles.previewName}>{point.name}</Text>
            <Text style={styles.previewDetails}>{renderPreviewDetails(point)}</Text>
          </View>
        ))}
        {previewPoints.length > 10 && (
          <Text style={styles.moreText}>
            {translatePlural('map:components.UserPoints.ImportWizard.morePointsCount', previewPoints.length - 10)}</Text>
        )}
      </View>

      {preview?.summary.warnings.length ? (
        <Text style={styles.warningText}>
          {preview.summary.warnings.join('\n')}
        </Text>
      ) : null}

      {previewLines.length > 0 && (
        <Text style={styles.errorText}>
          {i18nT('map:components.UserPoints.ImportWizard.oshibki_a939e151', { value1: formatInteger(previewLines.length) })}
        </Text>
      )}
      {previewLines.map((line, index) => <Text style={styles.errorText} key={index}>{line}</Text>)}
      {reportFailed && <Text style={styles.errorText}>{i18nT('map:components.UserPoints.ImportWizard.reportError')}</Text>}
      {previewLines.length > 0 && (
        <ButtonGroup size="sm">
          <Button label={i18nT('map:components.UserPoints.ImportWizard.saveReport')}
            variant="secondary" loading={isLoading} onPress={() => saveReport(previewLines, false)} />
        </ButtonGroup>
      )}

      {!!error && <Text style={styles.errorText}>{error}</Text>}

      {!canImport && <Text style={styles.errorText}>{i18nT('map:components.UserPoints.ImportWizard.previewUnavailable')}</Text>}
      <ButtonGroup style={styles.buttonRow}>
        <Button
          label={i18nT('map:components.UserPoints.ImportWizard.nazad_ec1e4298')}
          onPress={reset}
          variant="secondary"
          disabled={isLoading}
        />
        <Button
          label={i18nT('map:components.UserPoints.ImportWizard.importirovat_0ee7724f')}
          onPress={handleImport}
          disabled={isLoading || !canImport}
        />
      </ButtonGroup>
    </View>
  );

  const renderProgress = () => (
    <View style={styles.stepContainer}>
      <Text style={styles.title}>{i18nT('map:components.UserPoints.ImportWizard.import_dannyh_4bac58f5')}</Text>
      <ActivityIndicator size="large" style={styles.loader} />
      <Text style={styles.subtitle}>{i18nT('map:components.UserPoints.ImportWizard.pozhaluysta_podozhdite_36472eaa')}</Text>
    </View>
  );

  const renderComplete = () => {
    const lines = report?.lines ?? [];
    const result = importResult;
    const confirmed = Boolean(result && preview && canConfirmScopedImport(result, preview));
    const summary = [
      result?.created != null && translatePlural('map:components.UserPoints.ImportWizard.createdPointsCount', result.created),
      result?.updated != null && i18nT('map:components.UserPoints.ImportWizard.obnovleno_value1_346dbca5', { value1: formatInteger(result.updated) }),
      report?.duplicates ? i18nT('map:components.UserPoints.ImportWizard.skippedDuplicates', { value1: formatInteger(report.duplicates) })
        : result?.skipped && !lines.length ? i18nT('map:components.UserPoints.ImportWizard.propuscheno_value1_8a402a35', { value1: formatInteger(result.skipped) }) : '',
    ].filter(Boolean).join('\n');
    return (
      <View style={styles.stepContainer}>
        <Text style={styles.title}>{error ? i18nT('map:components.UserPoints.ImportWizard.oshibka_importa_87808563')
          : i18nT('map:components.UserPoints.ImportWizard.import_zavershen_13bec714')}</Text>
        {!!summary && <Text style={styles.subtitle}>{confirmed ? summary :
          i18nT('map:components.UserPoints.ImportWizard.unconfirmedStats') + '\n' + summary}</Text>}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {lines.length > 0 && (
          <Text style={styles.errorText}>
            {i18nT('map:components.UserPoints.ImportWizard.oshibki_a939e151', { value1: formatInteger(lines.length) })}
          </Text>
        )}
        {lines.map((line, index) => <Text style={styles.errorText} key={index}>{line}</Text>)}
        {reportFailed && <Text style={styles.errorText}>{i18nT('map:components.UserPoints.ImportWizard.reportError')}</Text>}
        <ButtonGroup style={styles.buttonRow} size={lines.length ? 'sm' : 'md'}>
          {lines.length > 0 && (
            <Button label={i18nT('map:components.UserPoints.ImportWizard.saveReport')}
              variant="secondary" loading={isLoading} onPress={() => saveReport(lines, true)} />
          )}
          <Button label={i18nT('map:components.UserPoints.ImportWizard.gotovo_4585c81e')}
            onPress={() => { tokenRef.current++; onComplete(); }} />
        </ButtonGroup>
      </View>
    );
  };

  return (
    <ScrollView key={step} style={styles.container} contentContainerStyle={styles.content} testID="point-import-scroll">
      {step === 'intro' && renderIntro()}
      {step === 'preview' && renderPreview()}
      {step === 'progress' && renderProgress()}
      {step === 'complete' && renderComplete()}
    </ScrollView>
  );
};

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
    paddingVertical: DESIGN_TOKENS.spacing.xl,
  },
  stepContainer: {
    width: '100%',
    maxWidth: 720,
    padding: DESIGN_TOKENS.spacing.lg,
    borderRadius: DESIGN_TOKENS.radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web'
      ? ({
          boxShadow: (colors as any).boxShadows?.card ?? '0 8px 30px rgba(0,0,0,0.08)',
        } as any)
      : null),
  },
  title: {
    fontSize: DESIGN_TOKENS.typography.sizes.xl,
    fontWeight: '700' as any,
    color: colors.text,
    marginBottom: DESIGN_TOKENS.spacing.xs,
  },
  subtitle: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    color: colors.textMuted,
    marginBottom: DESIGN_TOKENS.spacing.lg,
  },
  sourceCard: {
    backgroundColor: colors.backgroundSecondary,
    padding: DESIGN_TOKENS.spacing.lg,
    borderRadius: DESIGN_TOKENS.radii.md,
    marginBottom: DESIGN_TOKENS.spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sourceTitle: {
    fontSize: DESIGN_TOKENS.typography.sizes.lg,
    fontWeight: '600' as any,
    color: colors.text,
    marginBottom: DESIGN_TOKENS.spacing.xxs,
  },
  sourceDescription: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    color: colors.textMuted,
    marginBottom: DESIGN_TOKENS.spacing.xs,
  },
  sourceFormats: {
    fontSize: DESIGN_TOKENS.typography.sizes.xs,
    color: colors.textMuted,
    fontStyle: 'italic',
  },
  previewList: {
    marginBottom: DESIGN_TOKENS.spacing.lg,
    width: '100%',
  },
  previewItem: {
    padding: DESIGN_TOKENS.spacing.md,
    backgroundColor: colors.backgroundSecondary,
    borderRadius: DESIGN_TOKENS.radii.sm,
    marginBottom: DESIGN_TOKENS.spacing.sm,
  },
  previewName: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    color: colors.text,
  },
  previewDetails: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    color: colors.textMuted,
    marginTop: DESIGN_TOKENS.spacing.xs,
  },
  moreText: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: DESIGN_TOKENS.spacing.md,
  },
  buttonRow: {
    marginTop: DESIGN_TOKENS.spacing.lg,
  },
  uploadButton: {
    padding: DESIGN_TOKENS.spacing.xl,
    backgroundColor: colors.backgroundSecondary,
    borderRadius: DESIGN_TOKENS.radii.md,
    borderWidth: 2,
    borderColor: colors.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    marginVertical: DESIGN_TOKENS.spacing.lg,
  },
  uploadText: {
    fontSize: DESIGN_TOKENS.typography.sizes.md,
    color: colors.primaryText,
    fontWeight: '600' as any,
  },
  loader: {
    marginVertical: DESIGN_TOKENS.spacing.xl,
    alignSelf: 'center',
  },
  errorText: {
    color: colors.danger,
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    marginTop: DESIGN_TOKENS.spacing.md,
  },
  warningText: {
    color: colors.warning ?? colors.textMuted,
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    marginTop: DESIGN_TOKENS.spacing.md,
  },
});
