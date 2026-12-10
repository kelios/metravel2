import { Redirect } from 'expo-router'

import { localeHubMetadata } from '@/utils/localeHubMetadata'

export default function BeLocaleHub() {
  return <Redirect href="/be/quests" />
}

export function generateMetadata() {
  return localeHubMetadata('be')
}
