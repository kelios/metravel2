import { render } from '@testing-library/react-native'

import { AboutIntroCard } from '@/components/about/AboutIntroCard'
import { SITE_OWNER_LEGAL_NAME } from '@/constants/legal'
import { METRAVEL_SOCIAL_LINKS } from '@/constants/socialLinks'

// #1999: Meta Business Verification сверяет зарегистрированное имя владельца с
// текстом сайта. На mobile web футера нет, поэтому имя несут «Контакты» и
// «О проекте» через общую карточку AboutIntroCard — и попадают в статический HTML.
describe('AboutIntroCard site owner line', () => {
  it('shows the registered owner name exactly as filed with Meta', async () => {
    const { getByTestId } = await render(
      <AboutIntroCard
        email="metraveldev@gmail.com"
        onSendMail={jest.fn()}
        onOpenUrl={jest.fn()}
        onOpenPrivacy={jest.fn()}
        onOpenCookies={jest.fn()}
        privacyHref="/privacy"
        cookiesHref="/cookies"
        socialLinks={METRAVEL_SOCIAL_LINKS}
      />,
    )

    expect(SITE_OWNER_LEGAL_NAME).toBe('Sauran Yuliya')
    expect(getByTestId('about-site-owner')).toHaveTextContent(`Владелец сайта: ${SITE_OWNER_LEGAL_NAME}`)
  })
  // #2099: метка «десктопный блок» скрывает заголовок на телефоне; /contact не
  // снимает его после гидратации, поэтому метка только у заголовка страницы.
  it.each([
    [false, false],
    [true, true],
  ])('isPageHeading=%s -> метка screenHeader=%s', async (isPageHeading, marked) => {
    const { toJSON } = await render(
      <AboutIntroCard
        email="metraveldev@gmail.com"
        onSendMail={jest.fn()}
        onOpenUrl={jest.fn()}
        onOpenPrivacy={jest.fn()}
        onOpenCookies={jest.fn()}
        privacyHref="/privacy"
        cookiesHref="/cookies"
        socialLinks={METRAVEL_SOCIAL_LINKS}
        isPageHeading={isPageHeading}
      />,
    )

    expect(JSON.stringify(toJSON()).includes('"screenHeader":"desktop"')).toBe(marked)
  })
})
