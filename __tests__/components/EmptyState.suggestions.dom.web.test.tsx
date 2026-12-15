it.each(['full', 'compact'] as const)('keeps %s search suggestions out of the focus order and the reset actionable', async (density) => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => require('@/constants/designSystem').getThemedColors(false),
  }))

  const { act, createElement }: typeof import('react') = require('react')
  const { createRoot }: typeof import('react-dom/client') = require('react-dom/client')
  const { default: EmptyState }: typeof import('@/components/ui/EmptyState') = require('@/components/ui/EmptyState')
  const onReset = jest.fn()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => root.render(createElement(EmptyState, {
      icon: 'search', title: 'Ничего не найдено', density, variant: 'search',
      suggestions: ['Проверьте написание', 'Попробуйте другие ключевые слова'],
      action: { label: 'Сбросить условия', onPress: onReset },
    })))

    const suggestions = [...container.querySelectorAll<HTMLElement>('[data-testid^="empty-state-suggestion-"]')]
    expect(suggestions.map((node) => node.textContent)).toEqual([
      'Проверьте написание', 'Попробуйте другие ключевые слова',
    ])
    for (const suggestion of suggestions) {
      expect(suggestion.closest('button, a[href], [role="button"], [tabindex]')).toBeNull()
    }

    const buttons = container.querySelectorAll<HTMLElement>('[role="button"], button')
    expect(buttons).toHaveLength(1)
    const reset = buttons[0]
    const beforeHints = reset.compareDocumentPosition(suggestions[0]) & Node.DOCUMENT_POSITION_FOLLOWING
    expect(Boolean(beforeHints)).toBe(density === 'compact')
    expect(reset.tagName).toBe('BUTTON')
    expect(reset.getAttribute('aria-label')).toBe('Сбросить условия')
    expect(reset.tabIndex).toBe(0)
    await act(async () => reset.focus())
    expect(document.activeElement).toBe(reset)

    // jsdom does not synthesize the native button's click on Enter.
    for (const detail of [0, 1]) {
      await act(async () => {
        reset.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }))
      })
    }
    expect(onReset).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
