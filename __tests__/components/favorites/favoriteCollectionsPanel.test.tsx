import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import FavoriteCollectionsPanel, { FavoriteCollectionMembership, type FavoriteCollectionsModel } from '@/components/favorites/FavoriteCollectionsPanel';
import { EMPTY_FAVORITE_COLLECTIONS, editFavoriteCollections, type FavoriteCollectionEdit } from '@/utils/localFavoriteCollections';

function Fixture() {
  const [data, setData] = React.useState(EMPTY_FAVORITE_COLLECTIONS);
  const [selectedId, select] = React.useState<number | null>(null);
  const model: FavoriteCollectionsModel = { key: 'synthetic', ready: true, error: false, busy: false, collections: data.groups,
    selected: data.groups.find(group => group.id === selectedId) ?? null, select,
    edit: async (change: FavoriteCollectionEdit) => { setData(old => editFavoriteCollections(old, change)); return true; }, retry: () => undefined };
  return <>
    <FavoriteCollectionsPanel model={model} />
    <FavoriteCollectionMembership model={model} item={{ id: 12, type: 'travel' }} title="Synthetic route" />
  </>;
}

test('#4486 create two local collections and assign one route to both, then remove only collection', async () => {
  await render(<Fixture />);
  await fireEvent.press(screen.getByTestId('favorite-collections-toggle'));
  for (const name of ['Spring', 'Autumn']) {
    await fireEvent.changeText(screen.getByTestId('favorite-collections-name'), name);
    await fireEvent.press(screen.getByTestId('favorite-collections-create'));
  }
  await fireEvent.press(screen.getByTestId('favorite-membership-travel:12'));
  await fireEvent.press(screen.getByTestId('favorite-membership-travel:12-1'));
  await fireEvent.press(screen.getByTestId('favorite-membership-travel:12-2'));
  expect(screen.getByTestId('favorite-membership-travel:12-1').props.accessibilityState.checked).toBe(true);
  expect(screen.getByTestId('favorite-membership-travel:12-2').props.accessibilityState.checked).toBe(true);
  await fireEvent.press(screen.getByTestId('favorite-collections-select-1'));
  await fireEvent.press(screen.getByTestId('favorite-collections-toggle'));
  await fireEvent.press(screen.getByTestId('favorite-collections-delete'));
  await fireEvent.press(screen.getByTestId('favorite-collections-delete-confirm'));
  expect(screen.queryByTestId('favorite-membership-travel:12-1')).toBeNull();
  expect(screen.getByTestId('favorite-membership-travel:12-2').props.accessibilityState.checked).toBe(true);
});
