import React, { createRef } from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { Keyboard, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native'

import KeyboardFormScrollView, { KeyboardFieldGroup, useKeyboardFormScroll } from '@/components/ui/KeyboardFormScrollView'

type Answer = (left: number, top: number, width: number, height: number) => void

/** A 667 pt window; the form fills it and the keyboard takes 300 pt. */
describe('KeyboardFormScrollView', () => {
  const scrollTo = jest.fn()
  const input = { measureLayout: (_content: unknown, answer: Answer) => answer(0, 600, 300, 48) }
  let focusedInput: unknown
  let listeners: Record<string, (event?: unknown) => void>
  let editor: ReturnType<typeof useKeyboardFormScroll>

  beforeEach(() => {
    scrollTo.mockClear()
    focusedInput = null
    listeners = {}
    jest.spyOn(Keyboard, 'metrics').mockReturnValue(undefined)
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: () => void) => {
      listeners[name] = listener
      return { remove: () => {} }
    }) as unknown as typeof Keyboard.addListener)
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockImplementation(() => focusedInput as never)
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation(((_content: unknown, answer: Answer) => answer(0, 560, 300, 130)) as never)
    Object.assign(ScrollView.prototype, {
      scrollTo,
      getInnerViewRef: () => ({}),
      measureInWindow: (answer: Answer) => answer(0, 0, 375, 667),
    })
  })
  afterEach(() => jest.restoreAllMocks())

  const Editor = () => { editor = useKeyboardFormScroll(); return null }
  const setup = async () => {
    const ref = createRef<ScrollViewInstance>()
    const own = { onScroll: jest.fn(), onLayout: jest.fn(), onContentSizeChange: jest.fn(), onFocus: jest.fn(), onBlur: jest.fn() }
    const view = await render(
      <KeyboardFormScrollView ref={ref} testID="scroll" contentContainerStyle={{ padding: 8, paddingBottom: 24 }} {...own}>
        <KeyboardFieldGroup testID="group"><TextInput testID="input" /></KeyboardFieldGroup>
        <Editor />
      </KeyboardFormScrollView>,
    )
    const scroll = () => view.getByTestId('scroll')
    return {
      view, ref, own, scroll,
      reserve: () => StyleSheet.flatten(scroll().props.contentContainerStyle).paddingBottom,
      keyboard: () => act(async () => { listeners.keyboardDidShow({ endCoordinates: { screenY: 367, height: 300 } }) }),
    }
  }

  it('adds the overlap to the form padding, and keeps the handlers and the ref of the form', async () => {
    const t = await setup()
    expect(t.reserve()).toBe(24)
    await t.keyboard()
    expect(t.reserve()).toBe(324)
    expect(t.ref.current).toBeTruthy()
    await fireEvent(t.scroll(), 'scroll', { nativeEvent: { contentOffset: { y: 10 } } })
    await fireEvent(t.scroll(), 'layout', { nativeEvent: { layout: {} } })
    await fireEvent(t.scroll(), 'contentSizeChange', 375, 1200)
    expect(t.own.onScroll).toHaveBeenCalledTimes(1)
    expect(t.own.onLayout).toHaveBeenCalledTimes(1)
    expect(t.own.onContentSizeChange).toHaveBeenCalledWith(375, 1200)
  })

  it('shows a bare field, and the whole group when the field has one', async () => {
    const t = await setup()
    await t.keyboard()
    focusedInput = input
    await fireEvent(t.scroll(), 'focus')
    // 600 + 48 + 16 - 367
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 297, animated: true })
    await fireEvent(t.view.getByTestId('group'), 'focus')
    await fireEvent(t.scroll(), 'focus')
    // The hint under the field: 560 + 130 + 16 - 367
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 339, animated: true })
    expect(t.own.onFocus).toHaveBeenCalled()
  })

  it('stops following a field after blur', async () => {
    const t = await setup()
    focusedInput = input
    await fireEvent(t.scroll(), 'focus')
    focusedInput = null
    await fireEvent(t.scroll(), 'blur')
    await t.keyboard()
    expect(scrollTo).not.toHaveBeenCalled()
    expect(t.own.onBlur).toHaveBeenCalledTimes(1)
  })

  it('scrolls to the caret line of an editor that React Native cannot see', async () => {
    const t = await setup()
    await t.keyboard()
    const node = { measureLayout: (_content: unknown, answer: Answer) => answer(0, 500, 300, 320) }
    await act(async () => editor!.focusGroup(node as never, { slice: { top: 200, height: 24 } }))
    // 500 + 200 + 24 + 16 - 367
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 373, animated: true })
    scrollTo.mockClear()
    await act(async () => editor!.releaseGroup(node as never))
    await t.keyboard()
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
