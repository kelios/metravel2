import type React from 'react'
import type { Root } from 'react-dom/client'

import { accessDecisionTravel } from '@/__tests__/fixtures/travelAccessDecision'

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

describe('TravelAccessDecisionSection (web)', () => {
  it('renders each source as a real new-tab anchor and marks the language of the record', () => {
    const Section = require('@/components/travel/details/sections/TravelAccessDecisionSection').default
    const container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => {
      root!.render(createElement(Section as React.ComponentType<any>, {
        travel: accessDecisionTravel(),
        sectionStyles: { sectionContainer: {}, sectionHeaderText: {}, sectionSubtitle: {} },
        onShowStart: jest.fn(),
      }))
    })

    const record = accessDecisionTravel().access_decision_v1 as { rules: unknown[] }
    expect(container.querySelectorAll('[role="list"] > [role="listitem"]')).toHaveLength(record.rules.length)
    const rule = container.querySelector('[data-testid="travel-access-rule-dog-closed"]')!
    const link = rule.querySelector('a')!
    expect(link.getAttribute('href')).toBe('https://www.tanap.sk/zvierata.pdf')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.querySelector('[lang="ru"]')?.textContent).toBe('Перечень троп')

    const unknown = container.querySelector('[data-testid="travel-access-rule-ticket-unknown"]')!
    expect(unknown.querySelector('a')).toBeNull()
  })
})
