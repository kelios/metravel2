import type { ProfileTabKey } from '@/components/profile/ProfileTabs';
import { isProfileTravelTab, PROFILE_TAB_GROUP, type ProfileTravelTabKey } from '@/components/screens/profile/profileTabGroups';

const expected = {
  overview: false, stats: false, countries: false, worldmap: false,
  travels: true, publishedTravels: true, draftTravels: true,
  favorites: false, history: false, subscribers: false, subscriptions: false,
} satisfies Record<ProfileTabKey, boolean>;

it('classifies every tab explicitly and keeps only authored trip lists in travel controls', () => {
  expect(Object.keys(PROFILE_TAB_GROUP).sort()).toEqual(Object.keys(expected).sort());
  for (const [tab, included] of Object.entries(expected)) {
    expect(isProfileTravelTab(tab as ProfileTabKey)).toBe(included);
  }
  const travelTabs: ProfileTravelTabKey[] = ['travels', 'publishedTravels', 'draftTravels'];
  expect(travelTabs.every(isProfileTravelTab)).toBe(true);
});
