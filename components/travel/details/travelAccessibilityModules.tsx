import SkipToContentLink from '@/components/accessibility/SkipToContentLink'
import AccessibilityAnnouncer from '@/components/accessibility/AccessibilityAnnouncer'
import { translate as i18nT } from '@/i18n'
import type { TravelDetailsAccessibilityChromeProps } from './TravelDetailsAccessibilityChrome'

// Both accessibility parts belong to the same deferred article chrome.
export { default as SkipToContentLink } from '@/components/accessibility/SkipToContentLink'
export { default as AccessibilityAnnouncer } from '@/components/accessibility/AccessibilityAnnouncer'

export default function TravelAccessibilityChrome({
  announcement,
  announcementPriority,
  showSkipToContentLink,
}: TravelDetailsAccessibilityChromeProps) {
  return (
    <>
      {showSkipToContentLink ? (
        <SkipToContentLink
          targetId="travel-main-content"
          label={i18nT('travel:components.travel.details.TravelDetailsAccessibilityChrome.skip_to_main_content_e6d1fd91')}
          initiallyVisible
          autoFocusOnMount
        />
      ) : null}
      {announcement ? (
        <AccessibilityAnnouncer
          message={announcement}
          priority={announcementPriority}
          id="travel-announcer"
        />
      ) : null}
    </>
  )
}
