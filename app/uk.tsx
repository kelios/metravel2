import { Redirect } from 'expo-router'

import { localeHubHref, localeHubMetadata } from '@/utils/localeHubMetadata'

export default function UkLocaleHub() {
  return <Redirect href={localeHubHref('uk')} />
}

export function generateMetadata() {
  return localeHubMetadata('uk')
}
