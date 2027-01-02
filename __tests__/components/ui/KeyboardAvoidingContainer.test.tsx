import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { Keyboard, LayoutAnimation, Platform, StyleSheet, Text, View } from 'react-native'

import KeyboardAvoidingContainer, { useKeyboardCompact } from '@/components/ui/KeyboardAvoidingContainer'
import { KeyboardFormContext } from '@/components/ui/keyboardFormContext'

type Measure = Parameters<View['measureInWindow']>[0]

/** iPhone SE: a 667 pt window. The container starts below a header and ends above a safe area. */
describe('KeyboardAvoidingContainer', () => {
  const originalOS = Platform.OS
  let frame: { y: number; height: number }
  let pending: Measure[] | null
  let listeners: Record<string, (event?: unknown) => void>

  beforeEach(() => {
    frame = { y: 120, height: 547 }
    pending = null
    listeners = {}
    jest.spyOn(Keyboard, 'metrics').mockReturnValue(undefined)
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: () => void) => {
      listeners[name] = listener
      return { remove: () => { delete listeners[name] } }
    }) as unknown as typeof Keyboard.addListener)
    jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((callback: Measure) => {
      if (pending) pending.push(callback)
      else callback(0, frame.y, 375, frame.height)
    })
  })
  afterEach(() => { jest.restoreAllMocks(); Platform.OS = originalOS })

  const Compact = () => <Text testID="compact">{String(useKeyboardCompact())}</Text>
  const show = (height: number) => act(async () => {
    listeners[Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow']({ duration: 0, endCoordinates: { screenY: 667 - height, height } })
  })
  const hide = () => act(async () => { listeners[Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide']() })
  const setup = async () => {
    const view = await render(<KeyboardAvoidingContainer testID="container" style={{ flex: 1, paddingBottom: 8 }}><Compact /></KeyboardAvoidingContainer>)
    return { view, reserve: () => StyleSheet.flatten(view.getByTestId('container').props.style).paddingBottom }
  }

  it.each(['ios', 'android'] as const)('reserves the whole overlap below a header on %s and gives it back', async (os) => {
    Platform.OS = os
    const { reserve } = await setup()
    expect(reserve()).toBe(8)
    await show(260)
    expect(reserve()).toBe(260)
    await show(300)
    expect(reserve()).toBe(300)
    await hide()
    expect(reserve()).toBe(8)
  })

  it('does not reserve the safe area below the container twice', async () => {
    frame = { y: 120, height: 513 }
    const { reserve } = await setup()
    await show(300)
    expect(reserve()).toBe(300 - 34)
  })

  it('reserves nothing once the window itself has shrunk', async () => {
    const { view, reserve } = await setup()
    await show(300)
    frame = { y: 120, height: 247 }
    await fireEvent(view.getByTestId('container'), 'layout', { nativeEvent: { layout: frame } })
    expect(reserve()).toBe(8)
  })

  it('sees a keyboard the previous screen left open', async () => {
    jest.mocked(Keyboard.metrics).mockReturnValue({ screenX: 0, screenY: 367, width: 375, height: 300 })
    const { reserve } = await setup()
    expect(reserve()).toBe(300)
  })

  it('gives the reserve back when it mounted while the keyboard was already leaving', async () => {
    Platform.OS = 'ios'
    // keyboardWillHide has passed; metrics stay until keyboardDidHide.
    jest.mocked(Keyboard.metrics).mockReturnValue({ screenX: 0, screenY: 367, width: 375, height: 300 })
    const { reserve } = await setup()
    await act(async () => { listeners.keyboardDidHide?.() })
    expect(reserve()).toBe(8)
  })

  it('ignores the full-screen frame iOS reports during a cross-fade', async () => {
    Platform.OS = 'ios'
    const { reserve } = await setup()
    await show(667)
    expect(reserve()).toBe(8)
  })

  it('moves with the keyboard in both directions on iOS', async () => {
    Platform.OS = 'ios'
    const configureNext = jest.spyOn(LayoutAnimation, 'configureNext').mockImplementation(() => {})
    await setup()
    const event = { duration: 250, easing: 'keyboard', endCoordinates: { screenY: 367, height: 300 } }
    await act(async () => { listeners.keyboardWillShow(event) })
    await act(async () => { listeners.keyboardWillHide(event) })
    expect(configureNext).toHaveBeenCalledTimes(2)
  })

  it('drops a measurement that answers after the keyboard has gone', async () => {
    const { reserve } = await setup()
    pending = []
    await show(300)
    await hide()
    await act(async () => pending!.forEach((answer) => answer(0, frame.y, 375, frame.height)))
    expect(reserve()).toBe(8)
  })

  it('tells pinned actions when a field needs their height', async () => {
    const { view } = await setup()
    expect(view.getByTestId('compact').props.children).toBe('false')
    await show(300)
    expect(view.getByTestId('compact').props.children).toBe('true')
    await hide()
    expect(view.getByTestId('compact').props.children).toBe('false')
    frame = { y: 120, height: 720 }
    await show(-53)
    expect(view.getByTestId('compact').props.children).toBe('false')
  })

  it('keeps the focus of a window from the form under it', async () => {
    const claim = jest.fn()
    const Inside = () => <Text testID="inside">{String(React.useContext(KeyboardFormContext))}</Text>
    const view = await render(
      <KeyboardFormContext.Provider value={{ claim, focusGroup: jest.fn(), releaseGroup: jest.fn() }}>
        <KeyboardAvoidingContainer testID="container"><Inside /></KeyboardAvoidingContainer>
      </KeyboardFormContext.Provider>,
    )
    await fireEvent(view.getByTestId('container'), 'focus')
    expect(claim).toHaveBeenCalledWith(null)
    expect(view.getByTestId('inside').props.children).toBe('null')
  })
})
