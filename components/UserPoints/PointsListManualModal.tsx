import React, { useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import FormFieldWithValidation from '@/components/forms/FormFieldWithValidation';
import SimpleMultiSelect from '@/components/forms/SimpleMultiSelect';
import Button from '@/components/ui/Button';
import ColorChip from '@/components/ui/ColorChip';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { MANUAL_COLOR_CHIP_SIZE } from './PointsList.styles';
import { PointsListStyles } from './types';
import { translate as i18nT } from '@/i18n'


type CategoryOption = {
  id: string;
  name: string;
};

type PointsListManualModalProps = {
  styles: PointsListStyles;
  visible: boolean;
  editingPointId: number | null;
  onClose: () => void;
  manualName: string;
  onChangeName: (value: string) => void;
  manualError: string | null;
  manualCoords: string;
  manualLat: string;
  onChangeLat: (value: string) => void;
  manualLng: string;
  onChangeLng: (value: string) => void;
  categoryOptions: CategoryOption[];
  manualCategoryIds: string[];
  onChangeCategoryIds: (values: string[]) => void;
  manualColorOptions: string[];
  manualColor: string;
  onChangeColor: (value: string) => void;
  isSavingManual: boolean;
  onSave: () => void;
};

export const PointsListManualModal: React.FC<PointsListManualModalProps> = ({
  styles,
  visible,
  editingPointId,
  onClose,
  manualName,
  onChangeName,
  manualError,
  manualCoords,
  manualLat,
  onChangeLat,
  manualLng,
  onChangeLng,
  categoryOptions,
  manualCategoryIds,
  onChangeCategoryIds,
  manualColorOptions,
  manualColor,
  onChangeColor,
  isSavingManual,
  onSave,
}) => {
  const colors = useThemedColors();
  const numericKeyboardType = Platform.OS === 'ios' || Platform.OS === 'android' ? 'numeric' : (undefined as any);
  // iOS KeyboardAvoidingView padding shrinks this card. Android Modal does not
  // resize with the IME, so the card itself moves up by the reported height.
  const [androidKeyboardPad, setAndroidKeyboardPad] = useState(0);
  useEffect(() => {
    if (!visible || Platform.OS !== 'android') {
      setAndroidKeyboardPad(0);
      return undefined;
    }
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      setAndroidKeyboardPad(event.endCoordinates?.height ?? 0);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setAndroidKeyboardPad(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [visible]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        testID="manual-point-keyboard-avoiding"
        style={styles.manualOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={styles.manualBackdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={i18nT('map:components.UserPoints.PointsListManualModal.zakryt_formu_6de04b27')}
        />
        <View style={[styles.manualModal, androidKeyboardPad > 0 ? { marginBottom: androidKeyboardPad } : null]}>
          <View style={styles.manualHeader}>
            <Text style={styles.manualTitle}>{editingPointId ? i18nT('map:components.UserPoints.PointsListManualModal.redaktirovat_tochku_db3835c8') : i18nT('map:components.UserPoints.PointsListManualModal.dobavit_tochku_vruchnuyu_4666a821')}</Text>
            <Button
              label={i18nT('common:action.close')}
              onPress={onClose}
              accessibilityLabel={i18nT('common:action.close')}
              size="sm"
              variant="secondary"
            />
          </View>

          <ScrollView
            testID="manual-point-scroll"
            style={styles.manualScroll}
            contentContainerStyle={styles.manualScrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <FormFieldWithValidation label={i18nT('map:components.UserPoints.PointsListManualModal.nazvanie_98d5f073')} required error={manualError && !manualName.trim() ? manualError : null}>
              <TextInput
                style={styles.manualInput}
                value={manualName}
                onChangeText={onChangeName}
                placeholder={i18nT('map:components.UserPoints.PointsListManualModal.naprimer_lyubimoe_kafe_e519b0f8')}
                placeholderTextColor={colors.textMuted}
              />
            </FormFieldWithValidation>

            <View style={styles.coordsRow}>
              <View style={styles.coordsCol}>
                <FormFieldWithValidation label={i18nT('map:components.UserPoints.PointsListManualModal.lat_8e1c785e')} required error={manualError && !manualCoords ? manualError : null}>
                  <TextInput
                    style={styles.manualInput}
                    value={manualLat}
                    onChangeText={onChangeLat}
                    placeholder="50.000000"
                    placeholderTextColor={colors.textMuted}
                    keyboardType={numericKeyboardType}
                  />
                </FormFieldWithValidation>
              </View>
              <View style={styles.coordsCol}>
                <FormFieldWithValidation label={i18nT('map:components.UserPoints.PointsListManualModal.lng_69d96b26')} required error={manualError && !manualCoords ? manualError : null}>
                  <TextInput
                    style={styles.manualInput}
                    value={manualLng}
                    onChangeText={onChangeLng}
                    placeholder="20.000000"
                    placeholderTextColor={colors.textMuted}
                    keyboardType={numericKeyboardType}
                  />
                </FormFieldWithValidation>
              </View>
            </View>

            <FormFieldWithValidation label={i18nT('map:components.UserPoints.PointsListManualModal.kategoriya_0941378c')} required>
              <SimpleMultiSelect
                data={categoryOptions.map((cat) => ({
                  value: cat.id,
                  label: cat.name,
                }))}
                value={manualCategoryIds}
                onChange={(vals) => onChangeCategoryIds(vals.filter((v): v is string => typeof v === 'string'))}
                labelField="label"
                valueField="value"
                search={false}
              />
            </FormFieldWithValidation>

            <FormFieldWithValidation label={i18nT('map:components.UserPoints.PointsListManualModal.tsvet_d73c5fa7')}>
              <View style={styles.manualColorRow}>
                {manualColorOptions.map((color) => {
                  const isSelected = manualColor === color;
                  return (
                    <ColorChip
                      key={color}
                      color={color}
                      selected={isSelected}
                      onPress={() => onChangeColor(color)}
                      accessibilityLabel={i18nT('map:components.UserPoints.PointsListManualModal.tsvet_value1_5d6679c3', { value1: color })}
                      chipSize={MANUAL_COLOR_CHIP_SIZE}
                      dotSize={20}
                      dotBorderWidth={1}
                      touchTargetSize={DESIGN_TOKENS.touchTarget.minWidth}
                    />
                  );
                })}
              </View>
            </FormFieldWithValidation>

            {manualError && manualName.trim() && manualCoords ? (
              <Text style={styles.manualErrorText}>{manualError}</Text>
            ) : null}
          </ScrollView>

          <View style={styles.manualFooter}>
            <Button
              label={i18nT('map:components.UserPoints.PointsListManualModal.sohranit_22439821')}
              onPress={onSave}
              disabled={isSavingManual}
              loading={isSavingManual}
              accessibilityLabel={isSavingManual ? i18nT('map:components.UserPoints.PointsListManualModal.sohranenie_e92faf5d') : i18nT('map:components.UserPoints.PointsListManualModal.sohranit_tochku_4307406d')}
              fullWidth
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};
