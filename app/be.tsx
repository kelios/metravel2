import { Redirect } from 'expo-router'

import { localeHubHref, localeHubMetadata } from '@/utils/localeHubMetadata'

export default function BeLocaleHub() {
  return <Redirect href={localeHubHref('be')} />
}

export function generateMetadata() {
  return localeHubMetadata('be')
}
