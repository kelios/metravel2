import { Redirect } from 'expo-router'

import { localeHubMetadata } from '@/utils/localeHubMetadata'

export default function EnLocaleHub() {
  return <Redirect href="/en/quests" />
}

export function generateMetadata() {
  return localeHubMetadata('en')
}
