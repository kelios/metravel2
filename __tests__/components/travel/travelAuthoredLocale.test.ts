import {
  AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1,
  resolveTravelAuthoredLocale,
} from '@/components/travel/details/travelAuthoredLocale';

const article992={
  id:992,
  slug:'kuda-poekhat-iz-krakova-s-sobakoi-17-mest-dlia-progulok-do-140-km-po-doroge',
  publish:true,
  content_updated_at:'2026-12-16T07:49:59.728316Z',
};

it('does not keep an editorial declaration for travel 992 after content_locale (#4260)',()=>{
  expect(AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1).toEqual([]);
  expect(resolveTravelAuthoredLocale(article992)).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...article992,id:993})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...article992,slug:'alias-or-another-article'})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...article992,publish:false})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...article992,content_updated_at:null})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...article992,content_updated_at:'2026-12-17T07:49:59.728316Z'})).toBeUndefined();
});

it('resolves travel 992 from content_locale without a declaration (#4260)',()=>{
  expect(resolveTravelAuthoredLocale({...article992,content_locale:'ru'})).toBe('ru');
  expect(resolveTravelAuthoredLocale({...article992,id:993,content_locale:'ru'})).toBe('ru');
});

it('records the reviewing board card for every declared revision',()=>{
  for(const row of AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1){
    expect(row.provenance).toMatch(/#\d{3,}/);
  }
});

it('prefers authoritative supported article metadata and does not declare an unsupported supplied locale',()=>{
  expect(resolveTravelAuthoredLocale({...article992,content_locale:'pl'})).toBe('pl');
  expect(resolveTravelAuthoredLocale({...article992,content_locale:'de'})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...article992,content_locale:null})).toBeUndefined();
  expect(resolveTravelAuthoredLocale({...article992,id:993,content_locale:'uk'})).toBe('uk');
});
