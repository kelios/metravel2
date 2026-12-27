import { useState } from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import TravelWizardStepBasic from '@/components/travel/TravelWizardStepBasic';
import { getEmptyFormData } from '@/utils/travelFormUtils';
import type { TravelFormData } from '@/types/types';

let mockMobile = false;
jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ isHydrated: true, isMobile: mockMobile }),
}));
jest.mock('@/hooks/useStepTransition', () => ({ useStepTransition: () => ({ animatedStyle: {} }) }));
jest.mock('@/components/travel/upsert/WizardStepFooter', () => () => null);
jest.mock('@/components/forms/TextInputComponent', () => {
  const { TextInput } = require('react-native');
  return ({ value, onChange }: { value: string; onChange: (text: string) => void }) =>
    <TextInput testID="name" value={value} onChangeText={onChange} />;
});
jest.mock('@/components/travel/ContentUpsertSection', () => {
  const { TextInput } = require('react-native');
  return ({ setFormData }: { setFormData: React.Dispatch<React.SetStateAction<TravelFormData>> }) =>
    <TextInput testID="description" onChangeText={(description: string) =>
      setFormData(previous => ({ ...previous, description }))} />;
});

function FirstStep({ save }: { save: () => Promise<void> }) {
  const [formData, setFormData] = useState(() => getEmptyFormData(null));
  return <TravelWizardStepBasic currentStep={1} totalSteps={6} formData={formData} setFormData={setFormData}
    onManualSave={save} snackbarVisible={false} snackbarMessage="" onDismissSnackbar={jest.fn()} onGoNext={jest.fn()} />;
}

it.each([true, false])('keeps badge, progress announcement, counter and summary in sync (mobile=%s)', async mobile => {
  mockMobile = mobile;
  const save = jest.fn().mockResolvedValue(undefined);
  const screen = await render(<FirstStep save={save} />);
  const progress = () => screen.getByTestId('travel-wizard-progress').props.accessibilityLabel;
  expect(screen.queryByText(/^Ошибки:/)).toBeNull();
  expect(screen.queryByText(/минимум/i)).toBeNull();
  expect(progress()).not.toMatch(/ошиб/i);

  await fireEvent.changeText(screen.getByTestId('name'), 'А');
  expect(screen.getByText('Ошибки: 1')).toBeTruthy();
  expect(progress()).toMatch(/1 ошибка/);
  if (mobile) await fireEvent.press(screen.getByText('1 ошибка'));
  expect(screen.queryByText(/Описание обязательно/)).toBeNull();
  expect(screen.getByText(/Название путешествия.*Минимум 3/)).toBeTruthy();

  await fireEvent.changeText(screen.getByTestId('name'), 'Алтай');
  expect(screen.queryByText(/^Ошибки:/)).toBeNull();
  expect(progress()).not.toMatch(/ошиб/i);
  await fireEvent.changeText(screen.getByTestId('name'), '');
  await fireEvent.press(screen.getByTestId('travel-wizard-save'));
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Ошибки: 2')).toBeTruthy();
  expect(progress()).toMatch(/2 ошибки/);
  if (mobile) await fireEvent.press(screen.getByText('2 ошибки'));
  expect(screen.getByText(/Описание обязательно/)).toBeTruthy();

  await fireEvent.changeText(screen.getByTestId('description'), 'История путешествия по Алтаю. '.repeat(2));
  expect(screen.getByText('Ошибки: 1')).toBeTruthy();
  expect(screen.queryByText(/Описание обязательно/)).toBeNull();
});
