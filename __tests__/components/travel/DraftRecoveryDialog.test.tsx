import { fireEvent, render } from '@testing-library/react-native';
import { getOnlyHost } from '@/__tests__/helpers/hostQueries';

import DraftRecoveryDialog from '@/components/travel/DraftRecoveryDialog';

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    overlay: 'rgba(0,0,0,0.5)',
    surface: '#ffffff',
    surfaceMuted: '#f3f4f6',
    primary: '#2f7d68',
    primarySoft: '#e8f3ef',
    text: '#111827',
    textMuted: '#6b7280',
    textOnPrimary: '#ffffff',
    border: '#d1d5db',
    boxShadows: {
      light: '0 1px 2px rgba(0,0,0,0.08)',
      medium: '0 2px 8px rgba(0,0,0,0.12)',
    },
  }),
}));

describe('DraftRecoveryDialog', () => {
  it('makes the saved-version choice explicit', async () => {
    const { getByText, getByLabelText } = await render(
      <DraftRecoveryDialog
        visible
        draftTimestamp={Date.now() - 60_000}
        onRecover={jest.fn()}
        onDiscard={jest.fn()}
      />,
    );

    expect(getByText('Есть несохранённые изменения')).toBeTruthy();
    expect(getByText(/локальный черновик этого путешествия/i)).toBeTruthy();
    expect(getByText(/Можно восстановить до/)).toBeTruthy();
    expect(getByLabelText('Удалить локальный черновик')).toBeTruthy();
    expect(getByLabelText('Продолжить с локального черновика')).toBeTruthy();
  });

  it('routes actions to discard and recover handlers', async () => {
    const onRecover = jest.fn();
    const onDiscard = jest.fn();
    const { getByLabelText } = await render(
      <DraftRecoveryDialog
        visible
        draftTimestamp={Date.now() - 60_000}
        onRecover={onRecover}
        onDiscard={onDiscard}
      />,
    );

    await fireEvent.press(getByLabelText('Удалить локальный черновик'));
    expect(onDiscard).not.toHaveBeenCalled();
    await fireEvent.press(getByLabelText('Отмена'));
    await fireEvent.press(getByLabelText('Продолжить с локального черновика'));
    await fireEvent.press(getByLabelText('Удалить локальный черновик'));
    await fireEvent.press(getByLabelText('Удалить'));

    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onRecover).toHaveBeenCalledTimes(1);
  });

  it('does not discard the only local draft on Android hardware Back', async () => {
    const onDiscard = jest.fn();
    const screen = await render(
      <DraftRecoveryDialog
        visible
        draftTimestamp={Date.now() - 60_000}
        onRecover={jest.fn()}
        onDiscard={onDiscard}
      />,
    );

    // The suite mock renders Modal as a host View, so the hardware-back
    // contract is the onRequestClose prop, not the host type name.
    getOnlyHost(screen.container, node => typeof node.props.onRequestClose === 'function').props.onRequestClose();

    expect(onDiscard).not.toHaveBeenCalled();
  });
});
