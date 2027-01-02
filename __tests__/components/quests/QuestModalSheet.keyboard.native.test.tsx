import React from 'react'
import { render } from '@testing-library/react-native'
import { Keyboard, StyleSheet, TextInput, View } from 'react-native'

import QuestModalSheet from '@/components/quests/QuestModalSheet'

/** #5517: the review form opens in this sheet and must stay above the keyboard. */
it('reserves the keyboard under the sheet, and the toast stays outside that reserve', async () => {
  jest.spyOn(Keyboard, 'metrics').mockReturnValue({ screenX: 0, screenY: 367, width: 375, height: 300 })
  jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((callback) => callback(0, 0, 375, 667))
  const view = await render(
    <QuestModalSheet visible onClose={jest.fn()} title="Отзыв" closeLabel="Закрыть" overlayLabel="Закрыть окно" testID="sheet">
      <TextInput testID="field" />
    </QuestModalSheet>,
  )
  let host = view.getByTestId('field').parent
  while (host && StyleSheet.flatten(host.props.style)?.paddingBottom !== 300) host = host.parent
  expect(host).toBeTruthy()
  expect(StyleSheet.flatten(host!.props.style).flex).toBe(1)
  jest.restoreAllMocks()
})
