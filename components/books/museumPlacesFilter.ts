import krakowPlaces from '@/data/travelBooks/museumPassports/krakow-places.compact.json';
import type {MuseumPassport} from '@/data/travelBooks/schema/museumPassports';
import type {MuseumPlaces} from '@/data/travelBooks/schema/museumPlaces';

type Museum=MuseumPassport['museums'][number];
/** `district`: '' — any, 'unknown' — not confirmed, otherwise the district number. */
export type MuseumFilter={query:string;district:string;visit:''|'visited'|'unvisited'};
export const noMuseumFilter:MuseumFilter={query:'',district:'',visit:''};

export const normalizeMuseumQuery=(value:string)=>value.toLocaleLowerCase('pl').normalize('NFD')
  .replace(/\p{M}/gu,'').replace(/ł/g,'l').trim().replace(/\s+/g,' ');

export const isMuseumFilterActive=({query,district,visit}:MuseumFilter)=>Boolean(normalizeMuseumQuery(query)||district||visit);

const checkedPlaces:readonly MuseumPlaces[]=[krakowPlaces];

/** Checked places of this exact edition (#5337): in another revision the numbers may name other museums. */
export const museumPlacesOf=({id,revision}:MuseumPassport):MuseumPlaces|null=>
  checkedPlaces.find(places=>places.bookId===id&&places.revision===revision)??null;

/** The list and the map share this one selection, so they can never disagree. */
export function filterMuseums(museums:readonly Museum[],filter:MuseumFilter,places:MuseumPlaces|null,visited:ReadonlySet<number>):Museum[]{
  const needle=normalizeMuseumQuery(filter.query);
  return museums.filter(museum=>{
    if(needle&&!normalizeMuseumQuery(museum.title).includes(needle))return false;
    if(filter.visit&&visited.has(museum.number)!==(filter.visit==='visited'))return false;
    if(!filter.district)return true;
    const district=places?.places[museum.number-1]?.[0]||0;
    return filter.district==='unknown'?!district:String(district)===filter.district;
  });
}
