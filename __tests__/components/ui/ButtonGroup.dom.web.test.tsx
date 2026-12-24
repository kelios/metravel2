import type React from 'react'

// #5313: на web нижнюю границу кнопки группы считает браузер. Числовая оценка ширины
// слова завышала её на 8–14 %, и пары кнопок вставали на телефоне столбиком. Значение
// обязано дойти до CSS как есть — и в серверном HTML, до гидратации.
let createElement: typeof import('react').createElement
let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup
let Button: React.ComponentType<any>
let ButtonGroup: React.ComponentType<any>
let sheet: () => string

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  ;({ renderToStaticMarkup } = require('react-dom/server.node'))
  Button = require('@/components/ui/Button').default
  ButtonGroup = require('@/components/ui/ButtonGroup').default
  const { StyleSheet } = require('react-native')
  sheet = () => StyleSheet.getSheet().textContent as string
})

const renderGroup = (props: Record<string, unknown> = {}) => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    createElement(
      ButtonGroup,
      props,
      createElement(Button, { label: 'Зарегистрироваться', variant: 'outline' }),
      createElement(Button, { label: 'Войти' }),
    ),
  )
  return [...host.querySelectorAll<HTMLElement>('[role="button"]')]
}

/** Значение свойства у элемента: inline-стиль либо последнее правило его атомарных классов. */
const cssValue = (element: HTMLElement, property: string): string | undefined => {
  const inline = element.style.getPropertyValue(property)
  if (inline) return inline
  const css = sheet()
  let value: string | undefined
  for (const className of element.className.split(/\s+/).filter(Boolean)) {
    const rule = new RegExp(`\\.${className}\\{([^}]*)\\}`).exec(css)?.[1] ?? ''
    for (const declaration of rule.split(';')) {
      const [name, ...rest] = declaration.split(':')
      if (name === property) value = rest.join(':')
    }
  }
  return value
}

it('gives each filling button a min-content lower bound, the touch floor and the compact padding', () => {
  const buttons = renderGroup()
  expect(buttons).toHaveLength(2)
  // Доля ряда — две строки подписи (#5348), не пол касания 44.
  expect(buttons.map((button) => cssValue(button, 'flex-basis'))).toEqual(['166px', '60px'])
  for (const button of buttons) {
    expect(cssValue(button, 'min-width')).toBe('min-content')
    expect(cssValue(button, 'max-width')).toBe('240px')
    expect(cssValue(button, 'padding-left')).toBe('8px')
    expect(cssValue(button, 'padding-right')).toBe('8px')
  }
})

it('keeps a wrapped link off min-content: groupLabel does not change the web branch', () => {
  const { Pressable } = require('react-native')
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    createElement(
      ButtonGroup,
      null,
      createElement(Pressable, { groupLabel: 'Смотреть маршруты', groupFontSize: 15, accessibilityRole: 'link' }),
      createElement(Pressable, { groupLabel: 'Открыть карту', groupFontSize: 15, accessibilityRole: 'link' }),
    ),
  )
  const links = [...host.querySelectorAll<HTMLElement>('[role="link"]')]
  expect(links).toHaveLength(2)
  for (const link of links) {
    expect(cssValue(link, 'min-width')).toBe('0px')
    expect(cssValue(link, 'flex-basis')).toBe('44px')
  }
})

it('keeps the min-content bound for a button wrapper that does not name its label', () => {
  const Wrapped = ({ style }: { style?: unknown }) =>
    createElement(Button, { label: 'Спросить про этот маршрут', style })
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    createElement(
      ButtonGroup,
      null,
      createElement(Wrapped),
      createElement(Button, { label: 'Создать авторский маршрут' }),
      createElement(Button, { label: 'Организовать поездку по маршруту' }),
    ),
  )
  const buttons = [...host.querySelectorAll<HTMLElement>('[role="button"]')]
  expect(buttons).toHaveLength(3)
  for (const button of buttons) expect(cssValue(button, 'min-width')).toBe('min-content')
})

it('leaves buttons sized by their label alone', () => {
  for (const button of renderGroup({ fill: false })) {
    expect(cssValue(button, 'min-width')).not.toBe('min-content')
    expect(cssValue(button, 'padding-left')).not.toBe('8px')
  }
})
