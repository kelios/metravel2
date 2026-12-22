import React from 'react'
import { Platform, TextInput } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'

import { ContactForm } from '@/components/about/ContactForm'
import * as linkPressProps from '@/components/ui/webLinkPressProps'

jest.mock('@/components/about/aboutStyles', () => ({
  useAboutStyles: () => ({}),
}))

jest.mock('expo-router', () => ({
  Link: ({ children, ...props }: React.PropsWithChildren<{ href: string; target: string; rel: string; testID: string }>) => {
    const { Text } = jest.requireActual('react-native')
    return <Text {...props} accessibilityRole="link">{children}</Text>
  },
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    textMuted: '#777',
    textOnPrimary: '#fff',
  }),
}))

jest.mock('@/i18n', () => ({
  translate: (key: string) => key,
}))

const originalPlatform = Platform.OS

const props = {
  formId: 'about-contact',
  response: { text: '', error: false },
  hp: '',
  onChangeHp: jest.fn(),
  name: '',
  email: '',
  message: '',
  onChangeName: jest.fn(),
  onChangeEmail: jest.fn(),
  onChangeMessage: jest.fn(),
  invalidName: false,
  invalidEmail: false,
  invalidMessage: false,
  invalidAgree: false,
  agree: false,
  onToggleAgree: jest.fn(),
  onSubmit: jest.fn(),
  isDisabled: true,
  sending: false,
  inputFocus: {},
  onFocusName: jest.fn(),
  onBlurName: jest.fn(),
  onFocusEmail: jest.fn(),
  onBlurEmail: jest.fn(),
  onFocusMessage: jest.fn(),
  onBlurMessage: jest.fn(),
  onKeyPress: jest.fn(),
  emailRef: React.createRef<TextInput>(),
  messageRef: React.createRef<TextInput>(),
  onSubmitEditingEmail: jest.fn(),
  onSubmitEditingMessage: jest.fn(),
  onOpenQuests: jest.fn(),
  questsHref: '/quests',
}

describe('ContactForm honeypot boundary', () => {
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform })
  })

  it.each(['ios', 'android'])('does not render the browser honeypot on %s', async (os) => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os })

    const { queryByTestId } = await render(<ContactForm {...props} />)

    expect(queryByTestId('contact-form-honeypot')).toBeNull()
  })

  it('keeps the honeypot on web', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })

    const { getByTestId } = await render(<ContactForm {...props} />)

    const honeypot = getByTestId('contact-form-honeypot', { includeHiddenElements: true })
    expect(honeypot.props['aria-hidden']).toBe(true)
    expect(honeypot.props.tabIndex).toBe(-1)
  })

  it('associates the visible email error with the field and retains an empty live region after correction', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    const { getByPlaceholderText, getByText, queryByText, getByTestId, rerender } = await render(
      <ContactForm {...props} email="qa" invalidEmail />,
    )
    const getEmail = () => getByPlaceholderText('home:components.about.ContactForm.email_9d826bfd')
    const emailError = () => getByText('home:components.about.ContactForm.nevernyy_e_mail_31ba55fd')
    const id = getEmail().props['aria-describedby']
    const liveRegion = () => getByTestId('contact-email-error')
    expect(getEmail().props['aria-invalid']).toBe(true)
    expect(id).toBeTruthy()
    expect(liveRegion().props.id).toBe(id)
    expect(liveRegion().props['aria-live']).toBe('polite')
    expect(liveRegion()).toHaveTextContent(emailError().props.children)

    await rerender(<ContactForm {...props} email="qa@example.com" />)
    expect(getEmail().props['aria-invalid']).toBeUndefined()
    expect(getEmail().props['aria-describedby']).toBeUndefined()
    expect(queryByText('home:components.about.ContactForm.nevernyy_e_mail_31ba55fd')).toBeNull()
    expect(liveRegion()?.props['aria-live']).toBe('polite')
  })

  it('associates name and message errors with unique live regions and clears only the corrected field', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    const { getByPlaceholderText, getByTestId, queryByText, rerender } = await render(
      <ContactForm {...props} invalidName invalidEmail invalidMessage />,
    )
    const fields = [
      ['name', 'imya_8ff1243b', 'ukazhite_imya_111e75b0'],
      ['email', 'email_9d826bfd', 'nevernyy_e_mail_31ba55fd'],
      ['message', 'soobschenie_a7b64c0e', 'napishite_soobschenie_6a0a05bf'],
    ] as const
    const field = (key: string) => getByPlaceholderText(`home:components.about.ContactForm.${key}`)
    const region = (key: string) => getByTestId(`contact-${key}-error`)
    const ids = fields.map(([key, placeholder, error]) => {
      const input = field(placeholder)
      expect(input.props['aria-invalid']).toBe(true)
      expect(input.props['aria-describedby']).toBe(region(key).props.id)
      expect(region(key).props['aria-live']).toBe('polite')
      expect(region(key)).toHaveTextContent(`home:components.about.ContactForm.${error}`)
      return region(key).props.id
    })
    expect(new Set(ids).size).toBe(3)

    await fireEvent(field(fields[0][1]), 'blur')
    expect(props.onBlurName).toHaveBeenCalled()
    await fireEvent.changeText(field(fields[0][1]), 'QA visitor')
    expect(props.onChangeName).toHaveBeenCalledWith('QA visitor')
    await rerender(<ContactForm {...props} name="QA visitor" invalidEmail invalidMessage />)
    expect(field(fields[0][1]).props['aria-invalid']).toBeUndefined()
    expect(field(fields[0][1]).props['aria-describedby']).toBeUndefined()
    expect(queryByText(`home:components.about.ContactForm.${fields[0][2]}`)).toBeNull()
    expect(region('name').props['aria-live']).toBe('polite')
    expect(field(fields[2][1]).props['aria-invalid']).toBe(true)

    await fireEvent(field(fields[2][1]), 'blur')
    expect(props.onBlurMessage).toHaveBeenCalled()
    await fireEvent.changeText(field(fields[2][1]), 'QA message')
    expect(props.onChangeMessage).toHaveBeenCalledWith('QA message')
    await rerender(<ContactForm {...props} name="QA visitor" message="QA message" invalidEmail />)
    expect(field(fields[2][1]).props['aria-invalid']).toBeUndefined()
    expect(field(fields[2][1]).props['aria-describedby']).toBeUndefined()
    expect(queryByText(`home:components.about.ContactForm.${fields[2][2]}`)).toBeNull()
    expect(region('message').props['aria-live']).toBe('polite')
    expect(field(fields[1][1]).props['aria-invalid']).toBe(true)
    expect(props.onSubmit).not.toHaveBeenCalled()
  })

  it.each(['web', 'ios', 'android'])('shows the keyboard shortcut hint only on web (%s)', async (os) => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os })

    const { queryByText } = await render(<ContactForm {...props} />)
    const hint = queryByText('home:components.about.ContactForm.shift_enter_novaya_stroka_enter_otpravit_web_26a15cc6')

    if (os === 'web') {
      expect(hint).toBeTruthy()
    } else {
      expect(hint).toBeNull()
    }
  })

  it('offers privacy next to the checkbox as a separate link only on the opted-in web form (#3992)', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    const { getByTestId, getByRole, queryByTestId, getByDisplayValue, rerender } = await render(
      <ContactForm {...props} name="QA visitor" message="Draft" agree showConsentPrivacyLink />,
    )
    const link = getByTestId('contact-consent-privacy-link')
    expect(link.props.accessibilityRole).toBe('link')
    expect(link.props.href).toBe('/privacy')
    expect(link.props.target).toBe('_blank')
    expect(link.props.rel).toBe('noopener')
    expect(getByRole('checkbox').props.accessibilityState.checked).toBe(true)
    expect(getByDisplayValue('QA visitor')).toBeTruthy()
    expect(getByDisplayValue('Draft')).toBeTruthy()
    expect(props.onSubmit).not.toHaveBeenCalled()

    await rerender(<ContactForm {...props} />)
    expect(queryByTestId('contact-consent-privacy-link')).toBeNull()
  })

  it('answers the "how do I join a quest" question above the fields and links to quests with the supplied locale (#3284/#4130)', async () => {
    const linkPropsSpy = jest.spyOn(linkPressProps, 'webLinkPressProps')
    const onOpenQuests = jest.fn()
    const { getByTestId, getByText } = await render(<ContactForm {...props} onOpenQuests={onOpenQuests} questsHref="/pl/quests" />)

    expect(getByText('home:components.about.ContactForm.questHintTitle')).toBeTruthy()
    expect(getByText('home:components.about.ContactForm.questHintText')).toBeTruthy()
    expect(linkPropsSpy).toHaveBeenCalledWith({ href: '/pl/quests', navigate: onOpenQuests })
    linkPropsSpy.mockRestore()
    await fireEvent.press(getByTestId('contact-quest-hint-link'))
    expect(onOpenQuests).toHaveBeenCalledTimes(1)
  })
})
