import { Redirect } from 'expo-router'

import { localeHubHref, localeHubMetadata } from '@/utils/localeHubMetadata'

export default function PlLocaleHub() {
  return <Redirect href={localeHubHref('pl')} />
}

export function generateMetadata() {
  return localeHubMetadata('pl')
}
