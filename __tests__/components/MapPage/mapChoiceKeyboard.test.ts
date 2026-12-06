import type { KeyboardEvent } from 'react'
import { moveMapChoiceFocus } from '@/components/MapPage/mapChoiceKeyboard'

describe('map choice keyboard activation', () => {
  it.each(['tab', 'radio'] as const)('moves focus and activates the next enabled %s once', role => {
    const group = document.createElement('div')
    document.body.append(group)
    const options = [false, true, false].map((disabled) => {
      const option = document.createElement('div')
      option.setAttribute('role', role)
      option.setAttribute('aria-disabled', String(disabled))
      option.tabIndex = -1
      group.append(option)
      return option
    })
    const activate = jest.fn()
    options[2].addEventListener('click', activate)
    const first = options[0]
    first.focus()
    const key = (key: string, target: HTMLElement, repeat = false) => ({
      key, target, repeat, currentTarget: group,
      preventDefault: jest.fn(), stopPropagation: jest.fn(),
    })
    const right = key('ArrowRight', first)
    moveMapChoiceFocus(right as unknown as KeyboardEvent<HTMLElement>, role)
    expect(right.preventDefault).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(options[2])
    expect(activate).toHaveBeenCalledTimes(1)

    const space = key(' ', options[2])
    moveMapChoiceFocus(space as unknown as KeyboardEvent<HTMLElement>, role)
    expect(activate).toHaveBeenCalledTimes(role === 'radio' ? 2 : 1)
    moveMapChoiceFocus(key(' ', options[2], true) as unknown as KeyboardEvent<HTMLElement>, role)
    expect(activate).toHaveBeenCalledTimes(role === 'radio' ? 2 : 1)
    group.remove()
  })
})
