/**
 * @jest-environment jsdom
 *
 * Regression: mobile touch swipe must survive the browser's implicit pointer
 * capture. Chromium and iOS Safari implicitly capture touch pointers, so EVERY
 * finger release fires `lostpointercapture` BEFORE `touchend`. The handler for
 * `lostpointercapture` (needed for the mouse drag path) must not cancel a
 * touch-driven drag, otherwise the slider follows the finger and snaps back on
 * release — the recurring "мёртвый свайп" on iPhone (broken 2026-06-19, 3e075b26).
 */

import React from 'react'
import { render as renderTree, act } from '@testing-library/react-native'
import type { RenderResult } from '@testing-library/react-native'

import { useSliderPointerDrag } from '@/components/travel/sliderParts/useSliderPointerDrag'

const SLIDE_WIDTH = 300

type TouchPoint = { clientX: number; clientY: number }

function dispatchTouch(node: HTMLElement, type: string, touches: TouchPoint[]) {
  const event = new Event(type, { bubbles: true, cancelable: true }) as any
  event.touches = touches
  event.changedTouches = touches
  node.dispatchEvent(event)
}

function createHarness(isMobile = true) {
  const viewportNode = document.createElement('div')
  const wrapperNode = document.createElement('div')
  document.body.appendChild(wrapperNode)
  wrapperNode.appendChild(viewportNode)

  const indexRef = { current: 0 }
  const containerWRef = { current: SLIDE_WIDTH }
  const applyOffset = jest.fn()
  const scrollTo = jest.fn()
  const onSlideTap = jest.fn()
  const onInteractionStart = jest.fn()
  const snapOffsetForIndex = jest.fn((idx: number) => -idx * SLIDE_WIDTH)

  function Harness() {
    useSliderPointerDrag({
      viewportRef: { current: viewportNode },
      wrapperRef: { current: wrapperNode },
      imagesLen: 3,
      isMobile,
      maxIndex: 2,
      indexRef,
      containerWRef,
      renderedSlideWidth: SLIDE_WIDTH,
      applyOffset,
      snapOffsetForIndex,
      stopAnimation: jest.fn(),
      scrollTo,
      pauseAutoplay: jest.fn(),
      resumeAutoplay: jest.fn(),
      dismissSwipeHint: jest.fn(),
      enablePrefetch: jest.fn(),
      onSlideTap,
      onInteractionStart,
    })
    return null
  }

  return { Harness, viewportNode, wrapperNode, applyOffset, scrollTo, onSlideTap, onInteractionStart, indexRef }
}

describe('useSliderPointerDrag — raw touch path vs implicit pointer capture', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('completes the swipe even when lostpointercapture fires before touchend', async () => {
    const { Harness, viewportNode, applyOffset, scrollTo } = createHarness()

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(<Harness />)
    })

    const y = 100
    await act(async () => {
      dispatchTouch(viewportNode, 'touchstart', [{ clientX: 290, clientY: y }])
      // horizontal drag: -150px = half a slide, well past the 30% threshold
      for (let i = 1; i <= 6; i++) {
        dispatchTouch(viewportNode, 'touchmove', [{ clientX: 290 - i * 25, clientY: y }])
      }
      // Browser order on finger release for implicitly captured touch pointers:
      // pointerup → lostpointercapture → touchend.
      viewportNode.dispatchEvent(new Event('lostpointercapture', { bubbles: true }))
      dispatchTouch(viewportNode, 'touchend', [])
    })

    // The gesture must resolve to the next slide, not be cancelled by
    // lostpointercapture racing ahead of touchend.
    expect(scrollTo).toHaveBeenCalledWith(1, true)
    // And the drag must not have been snapped back to slide 0 with a transition
    // (the visual signature of the dead swipe).
    const snapBackCalls = applyOffset.mock.calls.filter(
      ([offset, withTransition]) => offset === 0 && withTransition === true,
    )
    expect(snapBackCalls).toHaveLength(0)

    await act(async () => {
      await tree!.unmount()
    })
  })

  it('fires onSlideTap for a touch without movement past the axis threshold', async () => {
    const { Harness, viewportNode, scrollTo, onSlideTap, onInteractionStart, indexRef } = createHarness()
    indexRef.current = 1

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(<Harness />)
    })

    await act(async () => {
      dispatchTouch(viewportNode, 'touchstart', [{ clientX: 200, clientY: 100 }])
      // jitter below the 4px axis threshold — still a tap, not a drag
      dispatchTouch(viewportNode, 'touchmove', [{ clientX: 202, clientY: 101 }])
      dispatchTouch(viewportNode, 'touchend', [])
    })

    expect(onSlideTap).toHaveBeenCalledTimes(1)
    expect(onSlideTap).toHaveBeenCalledWith(1)
    expect(onInteractionStart).toHaveBeenCalledTimes(1)
    expect(scrollTo).not.toHaveBeenCalled()

    await act(async () => {
      await tree!.unmount()
    })
  })

  it('does NOT fire onSlideTap for a horizontal drag or a cancelled touch', async () => {
    const { Harness, viewportNode, scrollTo, onSlideTap } = createHarness()

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(<Harness />)
    })

    // Horizontal drag — resolves as swipe, not tap
    await act(async () => {
      dispatchTouch(viewportNode, 'touchstart', [{ clientX: 290, clientY: 100 }])
      for (let i = 1; i <= 6; i++) {
        dispatchTouch(viewportNode, 'touchmove', [{ clientX: 290 - i * 25, clientY: 100 }])
      }
      dispatchTouch(viewportNode, 'touchend', [])
    })
    expect(scrollTo).toHaveBeenCalledWith(1, true)
    expect(onSlideTap).not.toHaveBeenCalled()

    // Cancelled touch (e.g. browser pinch takeover) — not a tap either
    await act(async () => {
      dispatchTouch(viewportNode, 'touchstart', [{ clientX: 200, clientY: 100 }])
      dispatchTouch(viewportNode, 'touchcancel', [])
    })
    expect(onSlideTap).not.toHaveBeenCalled()

    await act(async () => {
      await tree!.unmount()
    })
  })

  it('releases the handoff only for slider navigation keys', async () => {
    const { Harness, wrapperNode, scrollTo, onInteractionStart } = createHarness()

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(<Harness />)
    })

    await act(async () => {
      wrapperNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    })
    expect(onInteractionStart).not.toHaveBeenCalled()

    await act(async () => {
      wrapperNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(onInteractionStart).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith(1)

    await act(async () => {
      await tree!.unmount()
    })
  })

  it('still snaps back via lostpointercapture for mouse-driven drags', async () => {
    const { Harness, viewportNode, applyOffset, scrollTo } = createHarness()

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(<Harness />)
    })

    const firePointer = (type: string, props: Record<string, unknown>) => {
      const event = new Event(type, { bubbles: true, cancelable: true }) as any
      Object.assign(event, props)
      viewportNode.dispatchEvent(event)
    }

    await act(async () => {
      firePointer('pointerdown', { pointerType: 'mouse', pointerId: 7, button: 0, clientX: 290, clientY: 100 })
      firePointer('pointermove', { pointerType: 'mouse', pointerId: 7, clientX: 250, clientY: 100 })
      // Mouse drag loses capture (e.g. browser steals it) — must reset + snap back.
      viewportNode.dispatchEvent(new Event('lostpointercapture', { bubbles: true }))
    })

    expect(scrollTo).not.toHaveBeenCalled()
    // snapOffsetForIndex(0) is -0, which Object.is-inequality would fail against 0
    const snapBack = applyOffset.mock.calls.find(
      ([offset, withTransition, duration]) => offset === 0 && withTransition === true && duration === 200,
    )
    expect(snapBack).toBeTruthy()

    await act(async () => {
      await tree!.unmount()
    })
  })

  it('fires onSlideTap for a desktop mouse click without movement (#5471)', async () => {
    const { Harness, viewportNode, scrollTo, onSlideTap, indexRef } = createHarness(false)
    indexRef.current = 1

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(<Harness />)
    })

    const firePointer = (type: string, props: Record<string, unknown>) => {
      const event = new Event(type, { bubbles: true, cancelable: true }) as any
      Object.assign(event, props)
      viewportNode.dispatchEvent(event)
    }

    await act(async () => {
      firePointer('pointerdown', { pointerType: 'mouse', pointerId: 3, button: 0, clientX: 180, clientY: 90 })
      firePointer('pointermove', { pointerType: 'mouse', pointerId: 3, clientX: 182, clientY: 91 })
      firePointer('pointerup', { pointerType: 'mouse', pointerId: 3, button: 0, clientX: 182, clientY: 91 })
    })

    expect(onSlideTap).toHaveBeenCalledTimes(1)
    expect(onSlideTap).toHaveBeenCalledWith(1)
    expect(scrollTo).not.toHaveBeenCalled()

    await act(async () => {
      await tree!.unmount()
    })
  })

  it('does NOT fire onSlideTap for a desktop mouse drag or pointercancel (#5471)', async () => {
    const { Harness, viewportNode, scrollTo, onSlideTap } = createHarness(false)

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(<Harness />)
    })

    const firePointer = (type: string, props: Record<string, unknown>) => {
      const event = new Event(type, { bubbles: true, cancelable: true }) as any
      Object.assign(event, props)
      viewportNode.dispatchEvent(event)
    }

    await act(async () => {
      firePointer('pointerdown', { pointerType: 'mouse', pointerId: 4, button: 0, clientX: 290, clientY: 100 })
      firePointer('pointermove', { pointerType: 'mouse', pointerId: 4, clientX: 210, clientY: 100 })
      firePointer('pointerup', { pointerType: 'mouse', pointerId: 4, button: 0, clientX: 210, clientY: 100 })
    })
    expect(scrollTo).toHaveBeenCalled()
    expect(onSlideTap).not.toHaveBeenCalled()

    await act(async () => {
      firePointer('pointerdown', { pointerType: 'mouse', pointerId: 5, button: 0, clientX: 180, clientY: 90 })
      firePointer('pointercancel', { pointerType: 'mouse', pointerId: 5, clientX: 180, clientY: 90 })
    })
    expect(onSlideTap).not.toHaveBeenCalled()

    await act(async () => {
      await tree!.unmount()
    })
  })
})
