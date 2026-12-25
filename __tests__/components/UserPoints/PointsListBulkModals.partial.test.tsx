import { fireEvent, render } from '@testing-library/react-native';
import { PointsListBulkModals } from '@/components/UserPoints/PointsListBulkModals';
import type { PointsListStyles } from '@/components/UserPoints/types';
import { getFixedTranslator } from '@/i18n';
import { PointStatus } from '@/types/userPoints';

const t = getFixedTranslator('ru');
const renderModal = (retry: jest.Mock, canApply = true) => render(
  <PointsListBulkModals
    styles={{} as PointsListStyles} pointToDelete={null} onClosePointDelete={jest.fn()} onConfirmPointDelete={jest.fn()}
    showBulkEdit onCloseBulkEdit={jest.fn()} bulkStatus={PointStatus.VISITED} onBulkStatusChange={jest.fn()} onApplyBulkEdit={retry}
    showConfirmDeleteSelected={false} onCloseConfirmDeleteSelected={jest.fn()} selectedCount={2} onDeleteSelected={jest.fn()}
    partialDeleteResult={null} onClosePartialDeleteResult={jest.fn()}
    showConfirmDeleteAll={false} onCloseConfirmDeleteAll={jest.fn()} onDeleteAll={jest.fn()} isBulkWorking={false}
    bulkEditFailure={{confirmed:1,total:3,rejected:1,unconfirmed:0,notAttempted:1}} bulkEditCanApply={canApply}
  />
);

it('shows partial edit receipt and explicit accessible retry', async () => {
  const retry=jest.fn(); const screen=await renderModal(retry);
  expect(screen.getByTestId('bulk-points-failure').props.accessibilityRole).toBe('alert');
  await fireEvent.press(screen.getByLabelText(t('map:components.UserPoints.PointsListBulkModals.bulkRetryRemaining')));
  expect(retry).toHaveBeenCalledTimes(1);
});

it('blocks retry when a residual point is hidden by the current filter', async () => {
  const retry=jest.fn(); const screen=await renderModal(retry,false);
  await fireEvent.press(screen.getByLabelText(t('map:components.UserPoints.PointsListBulkModals.bulkRetryRemaining')));
  expect(retry).not.toHaveBeenCalled();
});
