import { Redirect } from 'expo-router'

import { localeHubMetadata } from '@/utils/localeHubMetadata'

export default function UkLocaleHub() {
  return <Redirect href="/uk/quests" />
}

export function generateMetadata() {
  return localeHubMetadata('uk')
}
