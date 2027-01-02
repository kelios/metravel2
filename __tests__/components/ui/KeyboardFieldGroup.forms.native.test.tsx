import React from 'react'
import { act, fireEvent, render, within } from '@testing-library/react-native'

import AdventRiddleTask from '@/components/advent/AdventRiddleTask'
import { ContactForm } from '@/components/about/ContactForm'
import QuestFeedbackDialog from '@/components/quests/QuestFeedbackDialog'
import FiltersUpsertComponent from '@/components/travel/FiltersUpsertComponent'
import PublishModerationAdminPanel from '@/components/travel/PublishModerationAdminPanel'
import PublishSeoCard from '@/components/travel/PublishSeoCard'
import { GalleryCaptionEditor } from '@/components/travel/gallery/GalleryCaptionEditor'
import YoutubeLinkComponent from '@/components/ui/YoutubeLinkComponent'
import { translate as t } from '@/i18n'

jest.mock('@/components/forms/MultiSelectField', () => ({ __esModule: true, default: () => null }))
jest.mock('@/context/AuthContext', () => ({ useAuth: (select: (state: unknown) => unknown) => select({ userId: null }) }))
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: () => ({ data: undefined }),
}))

const noop = () => undefined
type Screen = Awaited<ReturnType<typeof render>>
type Node = ReturnType<Screen['getByText']>

/** What the form scrolls into view for this field: the nearest `KeyboardFieldGroup` around it. */
const groupOf = (input: Node): Node => {
  let node = input.parent
  while (node && !(node.props.collapsable === false && node.props.onFocus)) node = node.parent
  if (!node) throw new Error('the field stands in no KeyboardFieldGroup')
  return node
}

const contact = {
  formId: 'contact', response: { text: '', error: false }, hp: '', onChangeHp: noop,
  name: '', email: '', message: '', onChangeName: noop, onChangeEmail: noop, onChangeMessage: noop,
  invalidName: true, invalidEmail: true, invalidMessage: true, invalidAgree: false, agree: false,
  onToggleAgree: noop, onSubmit: noop, isDisabled: true, sending: false, inputFocus: {},
  onFocusName: noop, onBlurName: noop, onFocusEmail: noop, onBlurEmail: noop, onFocusMessage: noop, onBlurMessage: noop,
  onKeyPress: noop, emailRef: { current: null }, messageRef: { current: null },
  onSubmitEditingEmail: noop, onSubmitEditingMessage: noop, onOpenQuests: noop, questsHref: '/quests',
}

/** #5517: text under a field that is outside the group stays behind the keyboard. */
describe('the text under a field is shown above the keyboard with the field', () => {
  it.each([
    ['imya_8ff1243b', 'ukazhite_imya_111e75b0'],
    ['email_9d826bfd', 'nevernyy_e_mail_31ba55fd'],
    ['soobschenie_a7b64c0e', 'napishite_soobschenie_6a0a05bf'],
  ])('contact form: %s', async (field, error) => {
    const view = await render(<ContactForm {...(contact as unknown as React.ComponentProps<typeof ContactForm>)} />)
    const input = view.getByLabelText(t(`home:components.about.ContactForm.${field}`))
    expect(within(groupOf(input)).getByText(t(`home:components.about.ContactForm.${error}`))).toBeTruthy()
  })

  it('quest feedback: the error that the submit puts under the field', async () => {
    const view = await render(
      <QuestFeedbackDialog visible onClose={noop} title="title" messageLabel="message" buildMessage={String} testIdPrefix="feedback" />,
    )
    await fireEvent.press(view.getByTestId('feedback-submit'))
    const error = view.getByTestId('feedback-error')
    const fields = ['name', 'email', 'message'].map((name) => groupOf(view.getByTestId(`feedback-${name}`)))
    expect(fields.filter((group) => within(group).queryByTestId('feedback-error'))).toHaveLength(1)
    expect(error).toBeTruthy()
  })

  it('wizard, media: the YouTube link error', async () => {
    const view = await render(<YoutubeLinkComponent label="YouTube" value="" onChange={noop} error="bad link" />)
    const input = view.getByPlaceholderText(t('shared:components.ui.YoutubeLinkComponent.vvedite_ssylku_na_youtube_b0fffb92'))
    expect(within(groupOf(input)).getByText('bad link')).toBeTruthy()
  })

  it('wizard, extras: the hint of the visited date', async () => {
    const lists = { categories: [], countries: [], transports: [], complexity: [], companions: [], over_nights_stay: [], month: [] }
    const view = await render(
      <FiltersUpsertComponent
        filters={lists as never} formData={{ id: 1, name: 'trip', ...lists } as never} setFormData={noop} onSave={noop}
        showSaveButton={false} showPreviewButton={false} showPublishControls={false} showCoverImage={false}
        showCountries={false} showCategories={false}
      />,
    )
    const input = view.getByLabelText(t('travel:components.travel.FiltersUpsertComponent.data_kogda_byl_v_puteshestvii_ceab8b37'))
    const hint = t('travel:components.travel.FiltersUpsertComponent.esli_tochnaya_data_ne_ukazana_kalendar_otnes_80347012')
    expect(within(groupOf(input)).getByText(hint)).toBeTruthy()
  })

  it('wizard, publish: the SEO counter and the moderator hint', async () => {
    const seo = await render(
      <PublishSeoCard colors={{}} styles={{}} formData={{ meta_description: 'text' } as never} setFormData={noop} />,
    )
    const description = groupOf(seo.getByTestId('travel-publish-meta-description'))
    expect(within(description).getByTestId('travel-publish-meta-description-counter')).toBeTruthy()

    const admin = await render(
      <PublishModerationAdminPanel
        colors={{} as never} styles={{}} rejectionComment="" onRejectionCommentChange={noop} onApprove={noop} onReject={noop}
      />,
    )
    const key = 'travel:components.travel.PublishModerationAdminPanel'
    const comment = admin.getByLabelText(t(`${key}.kommentariy_pri_otklonenii_cbbe2068`))
    expect(within(groupOf(comment)).getByText(t(`${key}.ukazhite_prichinu_otkloneniya_c5c0761c`))).toBeTruthy()
  })

  it('gallery: the caption counter', async () => {
    const view = await render(<GalleryCaptionEditor imageId="7" caption="abc" onCaptionChange={noop} />)
    expect(within(groupOf(view.getByTestId('gallery-caption-input-7'))).getByText('3/500')).toBeTruthy()
  })

  it('advent riddle: the answer to a wrong try', async () => {
    const view = await render(
      <AdventRiddleTask questions={[{ question: 'q', answer_pattern: { type: 'exact', value: 'yes' }, hint: 'look up' } as never]} xp={1} onComplete={noop} />,
    )
    const input = view.getByTestId('advent-riddle-input')
    await fireEvent.changeText(input, 'no')
    await act(async () => { fireEvent(input, 'submitEditing') })
    expect(within(groupOf(view.getByTestId('advent-riddle-input'))).getByTestId('advent-riddle-wrong')).toBeTruthy()
  })
})
