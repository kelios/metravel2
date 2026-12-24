import { fireEvent, render } from '@testing-library/react-native';
import { PointsListBulkModals } from '@/components/UserPoints/PointsListBulkModals';
import type { PointsListStyles } from '@/components/UserPoints/types';
import { getFixedTranslator } from '@/i18n';
import { PointStatus } from '@/types/userPoints';

const t = getFixedTranslator('ru');
const renderModal = (kind: 'edit'|'delete', retry: jest.Mock) => render(
  <PointsListBulkModals
    styles={{} as PointsListStyles} pointToDelete={null} onClosePointDelete={jest.fn()} onConfirmPointDelete={jest.fn()}
    showBulkEdit={kind==='edit'} onCloseBulkEdit={jest.fn()} bulkStatus={PointStatus.VISITED} onBulkStatusChange={jest.fn()} onApplyBulkEdit={retry}
    showConfirmDeleteSelected={kind==='delete'} onCloseConfirmDeleteSelected={jest.fn()} selectedCount={2} onDeleteSelected={retry}
    showConfirmDeleteAll={false} onCloseConfirmDeleteAll={jest.fn()} onDeleteAll={jest.fn()} isBulkWorking={false}
    bulkFailure={{confirmed:1,total:3,rejected:1,unconfirmed:0,notAttempted:1}}
  />
);
it.each(['edit','delete'] as const)('shows partial %s receipt and explicit accessible retry', async kind=>{
  const retry=jest.fn(); const screen=await renderModal(kind,retry);
  expect(screen.getByTestId('bulk-points-failure')).toBeTruthy();
  expect(screen.getByTestId('bulk-points-failure').props.accessibilityRole).toBe('alert');
  await fireEvent.press(screen.getByLabelText(t('map:components.UserPoints.PointsListBulkModals.bulkRetryRemaining')));
  expect(retry).toHaveBeenCalledTimes(1);
});
