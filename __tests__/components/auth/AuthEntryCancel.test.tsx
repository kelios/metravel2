import React from 'react'
import { render } from '@testing-library/react-native'

jest.mock('expo-router', () => {
  const React = require('react')
  return {
    Link: ({ href, children }: { href: string; children: React.ReactElement }) =>
      React.cloneElement(React.Children.only(children), { href }),
  }
})

import AuthEntryCancel from '@/components/auth/AuthEntryCancel'

const article = '/travels/solianaia-shakhta-velichka-podzemnaia-chasovnia-i-poezdka-iz-krakova?returnTo=%2Fsearch'

describe('AuthEntryCancel (#4158)', () => {
  it('links back to the sanitized route without signing in', async () => {
    const { getByTestId } = await render(<AuthEntryCancel redirect={article} />)
    expect(getByTestId('auth-entry-cancel').props.href).toBe(article)
    expect(getByTestId('auth-entry-cancel').props.accessibilityLabel).toBe('Вернуться к маршруту')
  })

  it('stays hidden when login has no route to return to', async () => {
    const plain = await render(<AuthEntryCancel redirect={undefined} />)
    expect(plain.queryByTestId('auth-entry-cancel')).toBeNull()
    const createTravel = await render(<AuthEntryCancel redirect="/login?intent=create-travel" />)
    expect(createTravel.queryByTestId('auth-entry-cancel')).toBeNull()
  })
})
