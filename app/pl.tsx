import { Redirect } from 'expo-router'

import { localeHubMetadata } from '@/utils/localeHubMetadata'

export default function PlLocaleHub() {
  return <Redirect href="/pl/quests" />
}

export function generateMetadata() {
  return localeHubMetadata('pl')
}
