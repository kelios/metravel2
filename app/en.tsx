import { Redirect } from 'expo-router'

import { localeHubHref, localeHubMetadata } from '@/utils/localeHubMetadata'

export default function EnLocaleHub() {
  return <Redirect href={localeHubHref('en')} />
}

export function generateMetadata() {
  return localeHubMetadata('en')
}
