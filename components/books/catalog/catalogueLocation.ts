import type {CatalogueCountry,CatalogueTheme} from '@/services/book/readyBooks/seriesCatalog';

export const CATALOGUE_THEMES=['all','mixed','castles','mountains','quests','museums'] as const satisfies readonly CatalogueTheme[];
export const CATALOGUE_COUNTRIES=['all','BY','PL'] as const satisfies readonly CatalogueCountry[];
/** Query keys of `/books` (#3695): `?theme=castles&country=PL`; «all» is the plain address. */
export const CATALOGUE_QUERY={theme:'theme',country:'country'} as const;

export type CatalogueFilter={theme:CatalogueTheme;country:CatalogueCountry};
export type CatalogueRouteParams={theme?:string|string[];country?:string|string[]};

export function catalogueQueryParams({theme,country}:CatalogueFilter){
  return {[CATALOGUE_QUERY.theme]:theme==='all'?null:theme,[CATALOGUE_QUERY.country]:country==='all'?null:country};
}

/** Only the two enum-valued catalogue filters follow a book navigation. */
export function catalogueHref(path:'/books'|`/books/${string}`,filter:CatalogueFilter){
  const query=new URLSearchParams();
  for(const [key,value] of Object.entries(catalogueQueryParams(filter)))if(value)query.set(key,value);
  const search=query.toString();
  return search?`${path}?${search}`:path;
}

/** A direct detail URL does not imply a catalogue choice. Unknown/duplicate values are ignored. */
export function catalogueFilterFromParams({theme,country}:CatalogueRouteParams):CatalogueFilter{
  return {
    theme:typeof theme==='string'&&(CATALOGUE_THEMES as readonly string[]).includes(theme)?theme as CatalogueTheme:'all',
    country:typeof country==='string'&&(CATALOGUE_COUNTRIES as readonly string[]).includes(country)?country as CatalogueCountry:'all',
  };
}

export function catalogueReturnHref(params:CatalogueRouteParams){
  return catalogueHref('/books',catalogueFilterFromParams(params));
}
