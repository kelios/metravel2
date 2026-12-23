import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import QuestPrintOptionsSheet from '@/components/quests/QuestPrintOptionsSheet';

jest.mock('@/components/ui/BottomSheet', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));

it('prepares only after an explicit click with the selected document audience', async () => {
  const onPrint = jest.fn();
  const tree = await render(<QuestPrintOptionsSheet onClose={jest.fn()} onPrint={onPrint} />);
  expect(tree.getByTestId('quest-print-audience-combined').props.accessibilityState.checked).toBe(true);
  await fireEvent.press(tree.getByTestId('quest-print-audience-player'));
  expect(tree.getByTestId('quest-print-audience-player').props.accessibilityState.checked).toBe(true);
  await fireEvent.press(tree.getByTestId('quest-print-navigation-organic'));
  expect(tree.getByTestId('quest-print-navigation-organic').props.accessibilityState.checked).toBe(true);
  await fireEvent.press(tree.getByTestId('quest-print-text-large'));
  expect(tree.getByTestId('quest-print-text-large').props.accessibilityState.checked).toBe(true);
  expect(onPrint).not.toHaveBeenCalled();
  await fireEvent.press(tree.getByTestId('quest-print-prepare'));
  expect(onPrint).toHaveBeenCalledWith({ audience: 'player', navigation: 'organic', textSize: 'large' });
});
