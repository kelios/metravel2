import type { ProfileTabKey } from '@/components/profile/ProfileTabs';

/** Exhaustive classification: a new profile tab must explicitly opt into the travel-list contract. */
export const PROFILE_TAB_GROUP = {
  overview: 'section',
  stats: 'section',
  countries: 'section',
  worldmap: 'section',
  travels: 'travel',
  publishedTravels: 'travel',
  draftTravels: 'travel',
  favorites: 'other',
  history: 'other',
  subscribers: 'section',
  subscriptions: 'section',
} as const satisfies Record<ProfileTabKey, 'travel' | 'section' | 'other'>;

export type ProfileTravelTabKey = {
  [K in ProfileTabKey]: typeof PROFILE_TAB_GROUP[K] extends 'travel' ? K : never
}[ProfileTabKey];

export const isProfileTravelTab = (tab: ProfileTabKey): tab is ProfileTravelTabKey =>
  PROFILE_TAB_GROUP[tab] === 'travel';
