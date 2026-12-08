import React, { useRef } from 'react'
import { fireEvent, render, waitFor } from '@testing-library/react'
import { Platform } from 'react-native'
import { useFocusTrap } from '@/hooks/useFocusTrap'

const originalPlatform = Platform.OS

function FocusTrapHarness({
  enabled = true,
  externalReturnRef,
  includeFocusableElements = true,
  focusContainerWhenEmpty = false,
}: {
  enabled?: boolean
  externalReturnRef?: React.RefObject<HTMLElement>
  includeFocusableElements?: boolean
  focusContainerWhenEmpty?: boolean
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const initialRef = useRef<HTMLButtonElement>(null)
  const internalReturnRef = useRef<HTMLElement>(null)
  const returnRef = externalReturnRef ?? internalReturnRef

  useFocusTrap(containerRef, { enabled, initialFocus: initialRef, returnFocus: returnRef, focusContainerWhenEmpty })

  return (
    <div ref={containerRef} tabIndex={focusContainerWhenEmpty ? -1 : undefined} data-testid="trap-container">
      {includeFocusableElements ? (
        <>
          <button ref={initialRef} data-testid="initial-btn">Initial</button>
          {!externalReturnRef && <button ref={returnRef as any} data-testid="return-btn">Return</button>}
          <button data-testid="last-btn">Last</button>
        </>
      ) : null}
    </div>
  )
}

function StackedFocusTrapsHarness({
  topEnabled = true,
  topHasFocusable = true,
}: {
  topEnabled?: boolean
  topHasFocusable?: boolean
}) {
  const lowerRef = useRef<HTMLDivElement>(null)
  const lowerInitialRef = useRef<HTMLButtonElement>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const topInitialRef = useRef<HTMLButtonElement>(null)

  useFocusTrap(lowerRef, { initialFocus: lowerInitialRef })
  useFocusTrap(topRef, {
    enabled: topEnabled,
    initialFocus: topHasFocusable ? topInitialRef : undefined,
  })

  return (
    <>
      <div ref={lowerRef} data-testid="lower-trap">
        <button ref={lowerInitialRef} data-testid="lower-initial">Lower initial</button>
      </div>
      {topEnabled ? (
        <div ref={topRef} data-testid="top-trap">
          {topHasFocusable ? (
            <button ref={topInitialRef} data-testid="top-initial">Top initial</button>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

function installAnimationFrameQueue() {
  let nextFrameId = 0
  const queuedFrames = new Map<number, FrameRequestCallback>()
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    nextFrameId += 1
    queuedFrames.set(nextFrameId, callback)
    return nextFrameId
  })
  jest.spyOn(window, 'cancelAnimationFrame').mockImplementation((frameId) => {
    queuedFrames.delete(frameId)
  })

  return {
    runNextFrame() {
      const next = queuedFrames.entries().next().value as [number, FrameRequestCallback] | undefined
      expect(next).toBeDefined()
      if (!next) return
      const [frameId, callback] = next
      queuedFrames.delete(frameId)
      callback(0)
    },
  }
}

function LargeFocusTrapHarness({ preferredIndex }: { preferredIndex?: number }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const initialRef = useRef<HTMLButtonElement>(null)
  useFocusTrap(containerRef, { initialFocus: initialRef })

  return (
    <div ref={containerRef} data-testid="large-trap">
      <div data-testid="control-group">
        {Array.from({ length: 60 }, (_, index) => (
          <button
            key={index}
            ref={index === preferredIndex ? initialRef : undefined}
            data-testid={`control-${index}`}
          >
            Control {index}
          </button>
        ))}
      </div>
      <button data-testid="outside-group">Outside group</button>
    </div>
  )
}

describe('useFocusTrap', () => {
  beforeAll(() => {
    ;(Platform as any).OS = 'web'
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  afterAll(() => {
    ;(Platform as any).OS = originalPlatform
  })

  it('keeps focus inside while lazy controls arrive after the opening frame', () => {
    const frames = installAnimationFrameQueue()
    const view = render(<FocusTrapHarness includeFocusableElements={false} focusContainerWhenEmpty />)
    const container = view.getByTestId('trap-container')
    expect(container.tabIndex).toBe(-1)
    expect(document.activeElement).toBe(container)
    frames.runNextFrame()
    fireEvent.keyDown(container, { key: 'Tab' })
    expect(document.activeElement).toBe(container)

    view.rerender(<FocusTrapHarness focusContainerWhenEmpty />)
    const first = view.getByTestId('initial-btn')
    const last = view.getByTestId('last-btn')
    fireEvent.keyDown(container, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
  })

  it.each([undefined, 40])('bounds initial style reads for a large dialog (preferred: %s)', (preferredIndex) => {
    const frames = installAnimationFrameQueue()
    const styleReads = jest.spyOn(window, 'getComputedStyle')
    const view = render(<LargeFocusTrapHarness preferredIndex={preferredIndex} />)
    const target = view.getByTestId(`control-${preferredIndex ?? 0}`)

    expect(document.activeElement).toBe(target)
    frames.runNextFrame()
    expect(document.activeElement).toBe(target)
    // Opening and RNW's focus-recovery frame must not inspect every control.
    expect(styleReads.mock.calls.filter(([element]) => element.tagName === 'BUTTON').length).toBeLessThanOrEqual(2)

    view.unmount()
  })

  it.each(['hidden', 'disabled', 'detached'])('falls back when the preferred target becomes %s before the recovery frame', (state) => {
    const frames = installAnimationFrameQueue()
    const view = render(<LargeFocusTrapHarness preferredIndex={40} />)
    const preferred = view.getByTestId('control-40') as HTMLButtonElement
    expect(document.activeElement).toBe(preferred)

    if (state === 'hidden') preferred.style.display = 'none'
    if (state === 'disabled') preferred.disabled = true
    if (state === 'detached') preferred.remove()

    frames.runNextFrame()

    expect(document.activeElement).toBe(view.getByTestId('control-0'))
    view.unmount()
  })

  it('does not reset focus that is already on another usable control inside the dialog', () => {
    const frames = installAnimationFrameQueue()
    const view = render(<FocusTrapHarness />)
    const middle = view.getByTestId('return-btn')
    const last = view.getByTestId('last-btn')

    middle.focus()
    frames.runNextFrame()
    expect(document.activeElement).toBe(middle)

    fireEvent.keyDown(middle, { key: 'Tab' })
    expect(document.activeElement).toBe(last)
    view.unmount()
  })

  it('recovers the keyboard-selected control instead of stealing focus on the opening frame', () => {
    const frames = installAnimationFrameQueue()
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    const view = render(<FocusTrapHarness />)
    const middle = view.getByTestId('return-btn')
    const last = view.getByTestId('last-btn')
    middle.focus()
    fireEvent.keyDown(middle, { key: 'Tab' })
    expect(document.activeElement).toBe(last)

    // Simulate the parent modal's asynchronous focus correction.
    outside.focus()
    frames.runNextFrame()
    expect(document.activeElement).toBe(last)
    view.unmount()
    outside.remove()
  })

  it('reads shared ancestor styles once per Tab and refreshes visibility on the next event', () => {
    installAnimationFrameQueue()
    const view = render(<LargeFocusTrapHarness />)
    const group = view.getByTestId('control-group')
    const styleReads = jest.spyOn(window, 'getComputedStyle')

    fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
    expect(document.activeElement).toBe(view.getByTestId('control-1'))
    expect(styleReads.mock.calls.filter(([element]) => element === group)).toHaveLength(1)

    group.style.display = 'none'
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
    expect(document.activeElement).toBe(view.getByTestId('outside-group'))

    group.style.display = ''
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
    expect(document.activeElement).toBe(view.getByTestId('control-0'))

    view.unmount()
  })

  it('cycles focus with Tab and Shift+Tab and restores focus on cleanup', async () => {
    const returnFocus = { current: { focus: jest.fn() } } as any
    const { getByTestId, unmount } = render(<FocusTrapHarness externalReturnRef={returnFocus} />)

    const container = getByTestId('trap-container')
    const initialButton = getByTestId('initial-btn') as HTMLButtonElement
    const lastButton = getByTestId('last-btn') as HTMLButtonElement

    await waitFor(() => expect(document.activeElement).toBe(initialButton))

    lastButton.focus()
    fireEvent.keyDown(container, { key: 'Tab' })
    expect(document.activeElement).toBe(initialButton)

    fireEvent.keyDown(container, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(lastButton)

    unmount()
    await waitFor(() => expect(returnFocus.current.focus).toHaveBeenCalled())
  })

  it('reasserts trigger focus after a parent modal cleanup overwrites the first frame', () => {
    const frames = installAnimationFrameQueue()

    const trigger = document.createElement('button')
    const modalCleanupTarget = document.createElement('button')
    document.body.append(trigger, modalCleanupTarget)
    trigger.focus()

    const returnFocus = { current: trigger }
    const view = render(<FocusTrapHarness externalReturnRef={returnFocus} />)
    view.unmount()

    // First post-layout frame restores the invoker.
    frames.runNextFrame()
    expect(document.activeElement).toBe(trigger)

    // RNW ModalFocusTrap uses a passive cleanup and may run after that frame.
    modalCleanupTarget.focus()
    expect(document.activeElement).toBe(modalCleanupTarget)

    // The guarded verification frame restores the real invocation target.
    frames.runNextFrame()
    expect(document.activeElement).toBe(trigger)

    trigger.remove()
    modalCleanupTarget.remove()
  })

  it('does not let an old verification frame steal focus from a newer top trap', () => {
    const frames = installAnimationFrameQueue()
    const oldTrigger = document.createElement('button')
    document.body.appendChild(oldTrigger)
    oldTrigger.focus()

    const oldView = render(
      <FocusTrapHarness externalReturnRef={{ current: oldTrigger }} />
    )
    oldView.unmount()

    // The old trap performs its first restore and queues one verification.
    frames.runNextFrame()
    expect(document.activeElement).toBe(oldTrigger)

    // A newer trap now owns focus before the old verification frame runs.
    const newView = render(<FocusTrapHarness />)
    const newInitial = newView.getByTestId('initial-btn') as HTMLButtonElement
    expect(document.activeElement).toBe(newInitial)

    frames.runNextFrame()
    expect(document.activeElement).toBe(newInitial)

    newView.unmount()
    oldTrigger.remove()
  })

  it('owns every Tab transition instead of relying on browser traversal', async () => {
    const { getByTestId, unmount } = render(<FocusTrapHarness />)
    const container = getByTestId('trap-container')
    const initialButton = getByTestId('initial-btn') as HTMLButtonElement
    const returnButton = getByTestId('return-btn') as HTMLButtonElement
    const lastButton = getByTestId('last-btn') as HTMLButtonElement

    await waitFor(() => expect(document.activeElement).toBe(initialButton))

    const forward = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    })
    container.dispatchEvent(forward)
    expect(forward.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(returnButton)

    fireEvent.keyDown(container, { key: 'Tab' })
    expect(document.activeElement).toBe(lastButton)

    fireEvent.keyDown(container, { key: 'Tab' })
    expect(document.activeElement).toBe(initialButton)

    fireEvent.keyDown(container, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(lastButton)

    initialButton.focus()
    returnButton.style.display = 'none'
    fireEvent.keyDown(container, { key: 'Tab' })
    expect(document.activeElement).toBe(lastButton)

    returnButton.style.display = ''
    lastButton.disabled = true
    initialButton.focus()
    fireEvent.keyDown(container, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(returnButton)
    lastButton.disabled = false

    const replacementLastButton = lastButton.cloneNode(true) as HTMLButtonElement
    lastButton.replaceWith(replacementLastButton)
    replacementLastButton.focus()
    const wrapAfterReplacement = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    })
    replacementLastButton.dispatchEvent(wrapAfterReplacement)
    expect(wrapAfterReplacement.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(initialButton)

    unmount()
  })

  it('does nothing when disabled', () => {
    const { getByTestId } = render(<FocusTrapHarness enabled={false} />)
    const initialButton = getByTestId('initial-btn') as HTMLButtonElement

    expect(document.activeElement).not.toBe(initialButton)
  })

  it('recovers focus into the trap when another modal moved it outside', async () => {
    const outsideButton = document.createElement('button')
    document.body.appendChild(outsideButton)
    const { getByTestId, unmount } = render(<FocusTrapHarness />)

    const initialButton = getByTestId('initial-btn') as HTMLButtonElement
    const lastButton = getByTestId('last-btn') as HTMLButtonElement
    await waitFor(() => expect(document.activeElement).toBe(initialButton))

    outsideButton.focus()
    fireEvent.keyDown(outsideButton, { key: 'Tab' })
    expect(document.activeElement).toBe(initialButton)

    outsideButton.focus()
    fireEvent.keyDown(outsideButton, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(lastButton)

    unmount()
    outsideButton.remove()
  })

  it('reasserts initial focus on the next frame after a parent modal steals it', () => {
    const queuedFrames: FrameRequestCallback[] = []
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      queuedFrames.push(callback)
      return queuedFrames.length
    })

    const outsideButton = document.createElement('button')
    document.body.appendChild(outsideButton)
    const view = render(<FocusTrapHarness />)
    const initialButton = view.getByTestId('initial-btn') as HTMLButtonElement

    expect(document.activeElement).toBe(initialButton)
    outsideButton.focus()
    expect(document.activeElement).toBe(outsideButton)

    queuedFrames[0]?.(0)

    expect(document.activeElement).toBe(initialButton)

    view.unmount()
    outsideButton.remove()
  })

  it('cancels the queued initial-focus frame on cleanup', () => {
    const cancelFrame = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 42)

    const view = render(<FocusTrapHarness />)
    view.unmount()

    expect(cancelFrame).toHaveBeenCalledWith(42)
  })

  it('does not let a stale lower frame steal focus from a newer top trap', () => {
    const queuedFrames: FrameRequestCallback[] = []
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      queuedFrames.push(callback)
      return queuedFrames.length
    })

    const outsideButton = document.createElement('button')
    document.body.appendChild(outsideButton)
    const view = render(<StackedFocusTrapsHarness topEnabled={false} />)

    view.rerender(<StackedFocusTrapsHarness topHasFocusable={false} />)
    outsideButton.focus()

    // This is the lower trap's frame, queued before the upper trap mounted.
    queuedFrames[0]?.(0)

    expect(document.activeElement).toBe(outsideButton)

    view.unmount()
    outsideButton.remove()
  })

  it('prevents Tab from escaping when the trap has no focusable controls', () => {
    const { getByTestId } = render(<FocusTrapHarness includeFocusableElements={false} />)
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })

    getByTestId('trap-container').dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })

  it('lets only the topmost trap own Tab and restores the lower trap after cleanup', async () => {
    const outsideButton = document.createElement('button')
    document.body.appendChild(outsideButton)
    const view = render(<StackedFocusTrapsHarness />)
    const topInitial = view.getByTestId('top-initial') as HTMLButtonElement

    await waitFor(() => expect(document.activeElement).toBe(topInitial))
    outsideButton.focus()
    fireEvent.keyDown(outsideButton, { key: 'Tab' })
    expect(document.activeElement).toBe(topInitial)

    view.rerender(<StackedFocusTrapsHarness topEnabled={false} />)
    const lowerInitial = view.getByTestId('lower-initial') as HTMLButtonElement
    await waitFor(() => expect(document.activeElement).toBe(lowerInitial))
    outsideButton.focus()
    fireEvent.keyDown(outsideButton, { key: 'Tab' })
    expect(document.activeElement).toBe(lowerInitial)

    view.unmount()
    outsideButton.remove()
  })
})
