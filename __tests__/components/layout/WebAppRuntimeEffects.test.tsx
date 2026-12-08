import { render, waitFor } from '@testing-library/react-native'

import WebAppRuntimeEffects from '@/components/layout/WebAppRuntimeEffects'

describe('WebAppRuntimeEffects', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('preserves native history.replaceState semantics', async () => {
    const originalReplaceState = window.history.replaceState

    const view = await render(<WebAppRuntimeEffects pathname="/search" />)

    expect(window.history.replaceState).toBe(originalReplaceState)

    await view.unmount()
    expect(window.history.replaceState).toBe(originalReplaceState)
  })

  it('moves focus to the real main-content anchor after navigation', async () => {
    const main = document.createElement('div')
    main.id = 'main-content'
    document.body.appendChild(main)

    const view = await render(<WebAppRuntimeEffects pathname="/search" />)

    // Do not start the fresh document inside the route; first Tab can reach the skip links.
    expect(document.activeElement).toBe(document.body)

    await view.rerender(<WebAppRuntimeEffects pathname="/places" />)
    await waitFor(() => {
      expect(document.activeElement).toBe(main)
    })
  })

  it('uses the post-header marker only for the scoped web pages and preserves the wrapper fallback', async () => {
    const main = document.createElement('div')
    main.id = 'main-content'
    document.body.appendChild(main)
    const marker = document.createElement('div')
    marker.id = 'route-main-content'
    main.appendChild(marker)
    const view = await render(<WebAppRuntimeEffects pathname="/login" />)
    expect(document.activeElement).toBe(main)
    await view.rerender(<WebAppRuntimeEffects pathname="/search" />)
    expect(document.activeElement).toBe(marker)
    marker.remove()
    await view.rerender(<WebAppRuntimeEffects pathname="/" />)
    expect(document.activeElement).toBe(main)
  })

  it('does not scroll a restored article when SPA navigation moves focus to the scoped marker', async () => {
    const scroller = document.createElement('div')
    document.body.appendChild(scroller)
    const marker = document.createElement('div')
    marker.id = 'route-main-content'
    scroller.appendChild(marker)
    const realFocus = marker.focus.bind(marker)
    const focus = jest.spyOn(marker, 'focus').mockImplementation(options => {
      if (!options?.preventScroll) scroller.scrollTop = 0
      realFocus(options)
    })
    const view = await render(<WebAppRuntimeEffects pathname="/search" />)
    scroller.scrollTop = 1234
    await view.rerender(<WebAppRuntimeEffects pathname="/travels/long-article" />)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(document.activeElement).toBe(marker)
    expect(scroller.scrollTop).toBe(1234)
  })

  it('preserves a control focused before lazy mount, then focuses main on a real navigation', async () => {
    const main = document.createElement('div')
    main.id = 'main-content'
    const button = document.createElement('button')
    button.textContent = 'Open conversation'
    main.appendChild(button)
    document.body.appendChild(main)
    button.focus()

    const view = await render(<WebAppRuntimeEffects pathname="/messages" />)

    expect(document.activeElement).toBe(button)

    await view.rerender(<WebAppRuntimeEffects pathname="/places" />)
    expect(document.activeElement).toBe(main)
  })

  it('focuses main when the initial active element is the application root', async () => {
    const root = document.createElement('div')
    root.id = 'root'
    root.tabIndex = -1
    const main = document.createElement('div')
    main.id = 'main-content'
    root.appendChild(main)
    document.body.appendChild(root)
    root.focus()

    await render(<WebAppRuntimeEffects pathname="/messages" />)

    expect(document.activeElement).toBe(main)
  })
})
