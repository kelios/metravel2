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
  expect(declaration.provenance).toContain('#4257');
  expect(resolveTravelAuthoredLocale(reviewed)).toBe('ru');
  expect(resolveTravelAuthoredLocale({...reviewed,id:993})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,slug:'alias-or-another-article'})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,publish:false})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,content_updated_at:null})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,content_updated_at:'2026-12-17T07:49:59.728316Z'})).toBeUndefined();
});

it('stops declaring a superseded revision after the article is edited or renamed (#4257)',()=>{
  expect(resolveTravelAuthoredLocale({
    id:992,
    slug:'kuda-poekhat-iz-krakova-s-sobakoi-16-mest-dlia-progulok-do-140-km-po-doroge',
    publish:true,
    content_updated_at:'2026-12-03T19:41:22.694491Z',
  })).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,content_updated_at:'2026-12-03T19:41:22.694491Z'})).toBeUndefined();
});

it('records the reviewing board card for every declared revision',()=>{
  for(const row of AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1){
    expect(row.provenance).toMatch(/#\d{3,}/);
  }
});

it('prefers authoritative supported article metadata and does not declare an unsupported supplied locale',()=>{
  expect(resolveTravelAuthoredLocale({...reviewed,content_locale:'pl'})).toBe('pl');
  expect(resolveTravelAuthoredLocale({...reviewed,content_locale:'de'})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...reviewed,content_locale:null})).toBe('ru');
  expect(resolveTravelAuthoredLocale({...reviewed,id:993,content_locale:'uk'})).toBe('uk');
});
