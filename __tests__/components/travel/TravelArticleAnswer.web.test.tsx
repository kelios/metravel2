import type React from 'react'
import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let root: Root | undefined

beforeAll(() => {
  // Same isolated RN-web recipe as the other real-DOM travel regressions.
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

describe('TravelArticleAnswer facts (web)', () => {
  it('renders cell links as real inline anchors, a new tab only for web pages', () => {
    const { TravelArticleAnswer } = require('@/components/travel/details/TravelArticleAnswer')
    const container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => {
      root!.render(createElement(TravelArticleAnswer as React.ComponentType<any>, {
        answer: {
          kind: 'facts',
          rows: [
            { label: 'Билеты', value: [{ text: 'Проверьте ' }, { text: 'цены', href: 'https://tpn.gov.pl/' }, { text: '.' }] },
            { label: 'Связь', value: [{ text: '+375 17 353 87 39', href: 'tel:+375173538739' }] },
          ],
        },
        onChoice: jest.fn(),
      }))
    })

    const [page, phone] = Array.from(container.querySelectorAll('a'))
    expect(page.getAttribute('href')).toBe('https://tpn.gov.pl/')
    expect(page.getAttribute('target')).toBe('_blank')
    expect(page.getAttribute('rel')).toBe('noopener noreferrer')
    expect(page.parentElement?.textContent).toBe('Проверьте цены.')
    expect(phone.getAttribute('href')).toBe('tel:+375173538739')
    expect(phone.hasAttribute('target')).toBe(false)
  })
})
