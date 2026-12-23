// #5350: каркас чипа сортировки держит ту же ширину, что настоящий чип, — иначе
// строка счётчика каталога сдвигается в момент ответа API.

import React from 'react'
import { StyleSheet } from 'react-native'
import { render } from '@testing-library/react-native'

import { QuestsCountPlaceholder } from '@/screens/tabs/QuestsCatalogPlaceholders'
import QuestsSortChips from '@/screens/tabs/QuestsSortChips'

it('заглушка значка равна значку настоящего чипа', async () => {
  const chips = await render(
    <QuestsSortChips
      styles={{}}
      colors={{ primary: '#000', textOnPrimary: '#fff' }}
      availableSortOrders={['popular']}
      activeSortOrder="default"
      onSelectSortOrder={jest.fn()}
    />,
  )
  const { size } = chips.getByTestId('feather-trending-up', { includeHiddenElements: true }).props

  const skeleton = await render(<QuestsCountPlaceholder styles={{}} withSortChip />)
  const chip = skeleton.getByTestId('quests-sort-placeholder', { includeHiddenElements: true })
  const ghostIcon = chip.children[0] as unknown as { props: { style: unknown } }

  expect(StyleSheet.flatten(ghostIcon.props.style as any)).toMatchObject({ width: size, height: size })
})
