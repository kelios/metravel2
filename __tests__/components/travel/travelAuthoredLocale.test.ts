import {
  AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1,
  resolveTravelAuthoredLocale,
} from '@/components/travel/details/travelAuthoredLocale';

const [declaration]=AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1;
const reviewed={
  id:declaration.id,
  slug:declaration.slug,
  publish:true,
  content_updated_at:declaration.contentUpdatedAt,
};

it('declares one approved published canonical revision without inferring another article’s language',()=>{
  expect(AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1).toHaveLength(1);
  expect(declaration.provenance).toContain('#3644');
  expect(resolveTravelAuthoredLocale(reviewed)).toBe('ru');
  expect(resolveTravelAuthoredLocale({...reviewed,id:993})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,slug:'alias-or-another-article'})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,publish:false})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,content_updated_at:null})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,content_updated_at:'2026-12-04T19:41:22.694491Z'})).toBeUndefined();
});

it('prefers authoritative supported article metadata and does not declare an unsupported supplied locale',()=>{
  expect(resolveTravelAuthoredLocale({...reviewed,content_locale:'pl'})).toBe('pl');
  expect(resolveTravelAuthoredLocale({...reviewed,content_locale:'de'})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,content_locale:null})).toBe('ru');
  expect(resolveTravelAuthoredLocale({...reviewed,id:993,content_locale:'uk'})).toBe('uk');
});
