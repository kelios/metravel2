import { fireEvent, render } from '@testing-library/react-native'

import { AboutIntroCard } from '@/components/about/AboutIntroCard'
import { SocialSection } from '@/components/about/SocialSection'
import { METRAVEL_SOCIAL_LINKS } from '@/constants/socialLinks'

describe('official MeTravel social links', () => {
  it('opens the canonical Facebook Page from the About card', async () => {
    const onOpenUrl = jest.fn()
    const { getByLabelText } = await render(
      <AboutIntroCard
        email="metraveldev@gmail.com"
        onSendMail={jest.fn()}
        onOpenUrl={onOpenUrl}
        onOpenPrivacy={jest.fn()}
        onOpenCookies={jest.fn()}
        privacyHref="/privacy"
        cookiesHref="/cookies"
        socialLinks={METRAVEL_SOCIAL_LINKS}
      />,
    )

    await fireEvent.press(getByLabelText('MeTravel в Facebook'))

    expect(onOpenUrl).toHaveBeenCalledWith(
      'https://www.facebook.com/profile.php?id=61590753359050',
    )
  })

  it('exposes Facebook alongside Instagram in the social section', async () => {
    const onOpenFacebook = jest.fn()
    const { getByLabelText } = await render(
      <SocialSection
        onOpenFacebook={onOpenFacebook}
        onOpenInstagram={jest.fn()}
        facebookHref={METRAVEL_SOCIAL_LINKS.facebook}
        instagramHref={METRAVEL_SOCIAL_LINKS.instagram}
      />,
    )

    await fireEvent.press(getByLabelText('MeTravel в Facebook'))

    expect(onOpenFacebook).toHaveBeenCalledTimes(1)
  })
})
