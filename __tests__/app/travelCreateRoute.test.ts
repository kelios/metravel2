import Create, { generateMetadata } from '@/app/(tabs)/travel/create';
import NewTravel, { generateMetadata as newMetadata } from '@/app/(tabs)/travel/new';
import Edit from '@/app/(tabs)/travel/[id]';
import { buildUpsertTravelSeoText } from '@/components/travel/upsert/upsertTravelSeo';

jest.mock('@/components/travel/upsert/LazyUpsertTravelRoute', () => () => null);

it('exports the named create document with the new wizard and its private canonical metadata', () => {
  expect(Create).toBe(NewTravel);
  expect(Create).not.toBe(Edit);
  expect(generateMetadata()).toEqual(newMetadata());
  expect(generateMetadata()).toMatchObject({
    ...buildUpsertTravelSeoText(true),
    robots: 'noindex, nofollow',
    alternates: { canonical: expect.stringMatching(/\/travel\/new$/) },
  });
});
