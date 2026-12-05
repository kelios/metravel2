import {selectCatalogue,type CatalogueCountry,type CatalogueTheme} from '@/services/book/readyBooks/seriesCatalog';
import {selectMiniDiaries} from '@/services/book/readyBooks/miniDiaries';
import {selectMuseumPassports} from '@/services/book/readyBooks/museumPassports';
import type {ReadyBookSummary} from '@/services/book/readyBooks/bookMetadata';
import type {BookSeries} from '@/types/readyBook';
import type {MiniDiary} from '@/data/travelBooks/schema/miniDiaries';
import type {MuseumPassport} from '@/data/travelBooks/schema/museumPassports';

export const CATALOGUE_THEMES=['all','mixed','castles','mountains','quests','museums'] as const satisfies readonly CatalogueTheme[];
export const CATALOGUE_COUNTRIES=['all','BY','PL'] as const satisfies readonly CatalogueCountry[];
/** Query keys of `/books` (#3695): `?theme=castles&country=PL`; «all» is the plain address. */
export const CATALOGUE_QUERY={theme:'theme',country:'country'} as const;

export type CatalogueSources={books:ReadyBookSummary[];series:BookSeries[];diaries:MiniDiary[];passports:MuseumPassport[]};
export type CatalogueFilter={theme:CatalogueTheme;country:CatalogueCountry};

/** Everything one filter pair shows: published editions, planned series, mini diaries and passports. */
export function selectCatalogueResults(sources:CatalogueSources,{theme,country}:CatalogueFilter){
  const {available,planned}=selectCatalogue(sources.books,sources.series,theme,country);
  const compact=selectMiniDiaries(sources.diaries,theme,country);
  const passports=selectMuseumPassports(sources.passports,theme,country);
  return {available,planned,compact,passports,count:available.length+planned.length+compact.length+passports.length};
}

/**
 * A theme with nothing in any country — not even an announced series — is not a working filter,
 * so it is not offered (#3619). «All» is always offered.
 */
export function offeredCatalogueThemes(sources:CatalogueSources):CatalogueTheme[]{
  return CATALOGUE_THEMES.filter(theme=>theme==='all'||selectCatalogueResults(sources,{theme,country:'all'}).count>0);
}

/** Filters from the address; an unknown or not offered value falls back to «all». */
export function parseCatalogueQuery(query:URLSearchParams|null,offered:readonly CatalogueTheme[]):CatalogueFilter{
  const theme=query?.get(CATALOGUE_QUERY.theme)?.trim().toLowerCase()??'';
  const country=query?.get(CATALOGUE_QUERY.country)?.trim().toUpperCase()??'';
  return {
    theme:(offered as readonly string[]).includes(theme)?theme as CatalogueTheme:'all',
    country:(CATALOGUE_COUNTRIES as readonly string[]).includes(country)?country as CatalogueCountry:'all',
  };
}

export function catalogueQueryParams({theme,country}:CatalogueFilter){
  return {[CATALOGUE_QUERY.theme]:theme==='all'?null:theme,[CATALOGUE_QUERY.country]:country==='all'?null:country};
}

/**
 * Ways out of an empty filter pair (#3619). With both conditions set: drop exactly the one whose
 * removal alone brings results back, or reset both when neither single step helps. With one
 * condition, dropping it is the reset.
 */
export function catalogueEmptyExits(sources:CatalogueSources,filter:CatalogueFilter):Array<'country'|'theme'|'both'>{
  if(filter.theme==='all'||filter.country==='all')return filter.theme==='all'&&filter.country==='all'?[]:['both'];
  const exits:Array<'country'|'theme'>=[];
  if(selectCatalogueResults(sources,{...filter,country:'all'}).count>0)exits.push('country');
  if(selectCatalogueResults(sources,{...filter,theme:'all'}).count>0)exits.push('theme');
  return exits.length?exits:['both'];
}
