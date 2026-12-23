import { filterBadgeGallery } from '@/components/achievements/BadgeGalleryContent';
import { MOCK_BADGES } from '@/api/achievementsMock';

test('#4831 40 badges, diacritics, exact groups/counts and secret-name exclusion', () => {
  const items = Array.from({ length: 40 }, (_, i) => ({ earned: i < 20,
    badge: { ...MOCK_BADGES[0], id: i + 1, name: i === 3 ? 'Łódź' : i === 31 ? 'Hidden answer' : `Badge ${i}`, isSecret: i === 31 } }));
  const groups = [{ slug: 'a', name: 'Group A', items: items.slice(0, 20) }, { slug: 'b', name: 'Group B', items: items.slice(20) }];
  expect(filterBadgeGallery(groups, 'all', '').flatMap(group => group.items)).toHaveLength(40);
  expect(filterBadgeGallery(groups, 'earned', '')[0].items).toHaveLength(20);
  expect(filterBadgeGallery(groups, 'locked', '')[0].items).toHaveLength(20);
  expect(filterBadgeGallery(groups, 'all', 'lodz')[0].items[0].badge.id).toBe(4);
  expect(filterBadgeGallery(groups, 'locked', 'Hidden answer')).toEqual([]);
  expect(filterBadgeGallery(groups, 'all', 'no matching badge')).toEqual([]);
});
