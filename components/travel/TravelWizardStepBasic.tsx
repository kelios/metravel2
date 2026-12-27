import React, { useCallback, useMemo, useRef, useState } from 'react';
import { type ScrollViewInstance, Animated, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Snackbar } from '@/ui/paper';

import ContentUpsertSection from '@/components/travel/ContentUpsertSection';
import MultiSelectField from '@/components/forms/MultiSelectField';
import TravelWizardHeader from '@/components/travel/TravelWizardHeader';
import { ValidatedTextInput } from '@/components/travel/ValidatedTextInput';
import { CollapsibleValidationSummary, ValidationSummary } from '@/components/travel/ValidationFeedback';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useResponsive } from '@/hooks/useResponsive';
import { useStepTransition } from '@/hooks/useStepTransition';
import { useThemedColors } from '@/hooks/useTheme';
import type { TravelFilters } from '@/hooks/useTravelFilters';
import { useTranslation } from '@/i18n/LocaleProvider';
import type { TravelFormData } from '@/types/types';
import { getContextualTips } from '@/utils/contextualTips';
import { hasToastBeenShown } from '@/utils/errorHelpers';
import { showToastMessage } from '@/utils/toast';
import { MIN_DRAFT_NAME_LENGTH } from '@/utils/travelFormNormalization';
import { validateStep } from '@/utils/travelWizardValidation';
import { buildQuickDraftRoute } from '@/utils/travelQuickDraftNavigation';
import { WIZARD_KEYBOARD_BEHAVIOR } from '@/components/travel/upsert/wizardKeyboard';
import WizardStepFooter from '@/components/travel/upsert/WizardStepFooter';
import { translate as i18nT } from '@/i18n'


interface StepMeta {
  title?: string;
  subtitle?: string;
  tipTitle?: string;
  tipBody?: string;
  nextLabel?: string;
}

interface TravelWizardStepBasicProps {
  currentStep: number;
  totalSteps: number;
  formData: TravelFormData;
  setFormData: React.Dispatch<React.SetStateAction<TravelFormData>>;
  onManualSave: (dataOverride?: TravelFormData) => Promise<TravelFormData | void>;
  snackbarVisible: boolean;
  snackbarMessage: string;
  onDismissSnackbar: () => void;
  onGoNext: () => void;
  stepErrors?: string[];
  firstErrorField?: string | null;
  autosaveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  autosaveBadge?: string;
  isSaveInFlight?: boolean;
  focusAnchorId?: string | null;
  onAnchorHandled?: () => void;
  stepMeta?: StepMeta;
  progress?: number;
  onStepSelect?: (step: number) => void;
  redirectDelayMs?: number;
  onPreview?: () => void;
  onOpenPublic?: () => void;
  onExit?: () => void;
  shareTripCountryField?: {
    countries: TravelFilters['countries'];
    isLoading: boolean;
  };
}

const EMPTY_ERRORS: string[] = [];
const KEYBOARD_BEHAVIOR = WIZARD_KEYBOARD_BEHAVIOR;

const getProgressPercent = (progress: number) => {
  const clampedProgress = Math.min(Math.max(progress, 0), 1);
  return Math.round(clampedProgress * 100);
};

const formatContextualTips = (formData: TravelFormData) => {
  const tips = getContextualTips(1, formData);
  if (tips.length === 0) return null;

  return tips.map((tip) => `${tip.title}: ${tip.message}`).join('\n\n');
};

function TravelWizardStepBasic({
  currentStep,
  totalSteps,
  formData,
  setFormData,
  onManualSave,
  snackbarVisible,
  snackbarMessage,
  onDismissSnackbar,
  onGoNext,
  stepErrors = EMPTY_ERRORS,
  firstErrorField,
  autosaveStatus,
  autosaveBadge,
  isSaveInFlight,
  focusAnchorId,
  onAnchorHandled,
  stepMeta,
  progress = currentStep / totalSteps,
  onStepSelect,
  redirectDelayMs = 250,
  onPreview,
  onOpenPublic,
  onExit,
  shareTripCountryField,
}: TravelWizardStepBasicProps) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const router = useRouter();
  const { isHydrated, isMobile } = useResponsive();
  const [nameEdited, setNameEdited] = useState(false);
  const [descriptionEdited, setDescriptionEdited] = useState(false);
  const [showAll, setShowAll] = useState(() => Boolean(formData.id));
  const showStepErrors = showAll || stepErrors.length > 0;
  React.useEffect(() => {
    if (focusAnchorId) setShowAll(true);
  }, [focusAnchorId]);
  const showNameErrors = showStepErrors || nameEdited;
  const showDescriptionErrors = showStepErrors || descriptionEdited;
  const { animatedStyle: stepAnimatedStyle } = useStepTransition({
    duration: 350,
    fadeIn: true,
    slideIn: true,
  });
  const contentScrollRef = useRef<ScrollViewInstance>(null);

  const styles = useMemo(() => createStyles(colors), [colors]);
  const isCompactLayout = isHydrated && isMobile;
  const progressPercent = getProgressPercent(progress);

  const validation = useMemo(() => validateStep(1, formData), [formData]);
  const errorMessages = validation.errors
    .filter(({ field }) => field === 'name' ? showNameErrors : showDescriptionErrors)
    .map(({ message }) => message);
  const warningMessages = validation.warnings.map(({ message }) => message);
  const contextualTipsBody = useMemo(() => formatContextualTips(formData), [formData]);

  const setDescription = useCallback<React.Dispatch<React.SetStateAction<TravelFormData>>>(
    (nextFormData) => {
      setDescriptionEdited(true);
      setFormData(nextFormData);
    },
    [setFormData],
  );

  const handleNameChange = useCallback((name: string) => {
    setNameEdited(true);
    setFormData((previousFormData) => ({ ...previousFormData, name }));
  }, [setFormData]);

  const handleCountriesChange = useCallback((value: string | number | (string | number)[]) => {
    const countries = (Array.isArray(value) ? value : [value]).map(String).filter(Boolean);
    setFormData((previousFormData) => ({ ...previousFormData, countries }));
  }, [setFormData]);

  const handleSave = useCallback((...args: Parameters<typeof onManualSave>) => {
    setShowAll(true);
    return onManualSave(...args);
  }, [onManualSave]);

  const handleQuickDraft = useCallback(async () => {
    setShowAll(true);
    const name = String(formData.name ?? '').trim();
    if (name.length < MIN_DRAFT_NAME_LENGTH) {
      void showToastMessage({
        type: 'error',
        text1: i18nT('travel:components.travel.TravelWizardStepBasic.zapolnite_nazvanie_dcc2bb40'),
        text2: i18nT('travel:components.travel.TravelWizardStepBasic.minimum_3_simvola_dlya_sohraneniya_chernovik_7c14db5e'),
      });
      return;
    }

    try {
      const savedTravel = await onManualSave();
      if (!savedTravel) return;
      void showToastMessage({
        type: 'success',
        text1: i18nT('travel:components.travel.TravelWizardStepBasic.chernovik_sohranen_7e87a328'),
        text2: i18nT('travel:components.travel.TravelWizardStepBasic.vy_mozhete_vernutsya_k_nemu_pozzhe_3705c03d'),
      });

      setTimeout(() => {
        router.push(buildQuickDraftRoute(savedTravel));
      }, redirectDelayMs);
    } catch (error) {
      if (!hasToastBeenShown(error)) {
        void showToastMessage({
          type: 'error',
          text1: i18nT('travel:components.travel.TravelWizardStepBasic.oshibka_sohraneniya_aa67ed89'),
          text2: i18nT('travel:components.travel.TravelWizardStepBasic.poprobuyte_esche_raz_55dd0b1f'),
        });
      }
    }
  }, [formData.name, onManualSave, redirectDelayMs, router]);

  return (
    <SafeAreaView style={styles.safeContainer} edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={KEYBOARD_BEHAVIOR}
        keyboardVerticalOffset={0}
      >
        <TravelWizardHeader
          canGoBack={!!onExit}
          onBack={onExit}
          title={stepMeta?.title ?? i18nT('travel:components.travel.TravelWizardStepBasic.default.title')}
          subtitle={stepMeta?.subtitle ?? i18nT('travel:components.travel.TravelWizardStepBasic.default.subtitle')}
          progressPercent={progressPercent}
          errorCount={errorMessages.length}
          warningCount={warningMessages.length}
          autosaveBadge={autosaveBadge}
          isSaveInFlight={isSaveInFlight}
          onPrimary={onGoNext}
          primaryLabel={stepMeta?.nextLabel ?? i18nT('travel:components.travel.TravelWizardStepBasic.default.nextLabel')}
          onSave={handleSave}
          onQuickDraft={handleQuickDraft}
          quickDraftLabel={i18nT('travel:components.travel.TravelWizardStepBasic.bystryy_chernovik_fade1968')}
          tipTitle={contextualTipsBody ? i18nT('travel:components.travel.TravelWizardStepBasic.sovety_2e15efc4') : stepMeta?.tipTitle}
          tipBody={contextualTipsBody ?? stepMeta?.tipBody}
          currentStep={currentStep}
          totalSteps={totalSteps}
          onStepSelect={onStepSelect}
          onPreview={onPreview}
          onOpenPublic={onOpenPublic}
        />

        {errorMessages.length > 0 && (
          <View
            style={styles.validationSummaryWrapper}
            accessibilityLiveRegion="polite"
            {...(Platform.OS === 'web' ? ({ 'aria-live': 'polite' } as any) : null)}
          >
            {isCompactLayout ? (
              <CollapsibleValidationSummary
                errorCount={errorMessages.length}
                warningCount={warningMessages.length}
                errorMessages={errorMessages}
                warningMessages={warningMessages}
              />
            ) : (
              <ValidationSummary
                errorCount={errorMessages.length}
                warningCount={warningMessages.length}
                errorMessages={errorMessages}
                warningMessages={warningMessages}
              />
            )}
          </View>
        )}

        <View style={[styles.mainWrapper, isCompactLayout && styles.mainWrapperCompact]}>
          <ScrollView
            ref={contentScrollRef}
            style={styles.contentColumn}
            contentContainerStyle={styles.contentContainer}
            keyboardShouldPersistTaps="handled"
          >
            <Animated.View style={[styles.contentInner, stepAnimatedStyle]}>
              <ValidatedTextInput
                label={i18nT('travel:components.travel.TravelWizardStepBasic.nazvanie_puteshestviya_22bb42d3')}
                value={formData.name || ''}
                onChange={handleNameChange}
                fieldName="name"
                showValidation={showNameErrors}
                step={1}
                required
                placeholder={i18nT('travel:components.travel.TravelWizardStepBasic.naprimer_nedelya_v_gruzii_87fa16d7')}
                hint={i18nT('travel:components.travel.TravelWizardStepBasic.kratkoe_i_ponyatnoe_nazvanie_kotoroe_otrazha_1987dd88')}
                nativeID="field-name"
              />

              {shareTripCountryField && (
                <View accessibilityState={{ busy: shareTripCountryField.isLoading }}>
                  <MultiSelectField
                    label={t('travel:articleShareTrip.countryLabel')}
                    accessibilityLabel={t('travel:articleShareTrip.countryLabel')}
                    items={shareTripCountryField.countries}
                    value={formData.countries}
                    onChange={handleCountriesChange}
                    labelField="title_ru"
                    valueField="country_id"
                    disabled={shareTripCountryField.isLoading}
                    testID="travel-wizard.step-basic.countries"
                  />
                </View>
              )}

              <ContentUpsertSection
                formData={formData}
                setFormData={setDescription}
                onManualSave={handleSave}
                firstErrorField={firstErrorField}
                autosaveStatus={autosaveStatus}
                focusAnchorId={focusAnchorId}
                onAnchorHandled={onAnchorHandled}
                visibleFields={['description']}
                showProgress={false}
                scrollViewRef={contentScrollRef}
              />
            </Animated.View>
          </ScrollView>
        </View>

        <WizardStepFooter
          onPrimary={onGoNext}
          primaryLabel={stepMeta?.nextLabel ?? i18nT('travel:components.travel.TravelWizardStepBasic.default.nextLabel')}
        />

        <Snackbar visible={snackbarVisible} onDismiss={onDismissSnackbar}>
          {snackbarMessage}
        </Snackbar>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
  safeContainer: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboardAvoid: {
    flex: 1,
  },
  mainWrapper: {
    flex: 1,
    flexDirection: 'row',
  },
  mainWrapperCompact: {
    flexDirection: 'column',
  },
  contentColumn: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: DESIGN_TOKENS.spacing.xs,
    paddingTop: DESIGN_TOKENS.spacing.sm,
    paddingBottom: DESIGN_TOKENS.spacing.xl,
    alignItems: 'center',
  },
  contentInner: {
    width: '100%',
    maxWidth: 980,
  },
  validationSummaryWrapper: {
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
    paddingVertical: DESIGN_TOKENS.spacing.sm,
  },
});

export default React.memo(TravelWizardStepBasic);
