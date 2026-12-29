import places from '@/data/travelBooks/museumPassports/krakow-places.json';
import compact from '@/data/travelBooks/museumPassports/krakow-places.compact.json';
import catalogue from '@/data/travelBooks/catalog.json';
import {compactMuseumPlaces} from '@/scripts/books/compact-museum-places.cjs';
import {museumPlacesSchema} from '@/data/travelBooks/schema/museumPlaces';

const edition=(catalogue as {museumPassports:{id:string;revision:string;museums:{number:number;title:string}[]}[]}).museumPassports
  .find(item=>item.id==='krakow-museum-passport')!;
const parsed=museumPlacesSchema.parse(places);
const named=(title:string)=>parsed.museums.find(museum=>museum.title===title)!;

it('covers every museum of the published edition in its own order (#5337)',()=>{
  expect(parsed.bookId).toBe(edition.id);
  expect(parsed.revision).toBe(edition.revision);
  expect(parsed.museums.map(({number,title})=>({number,title}))).toEqual(edition.museums.map(({number,title})=>({number,title})));
});

it('keeps unconfirmed places explicit instead of guessing a point',()=>{
  expect(parsed.museums.filter(museum=>museum.entrance)).toHaveLength(33);
  expect(named('KL Płaszów')).toMatchObject({entrance:null,district:null});
  expect(named('Muzeum Książąt Czartoryskich').entrance).toBeNull();
  const points=parsed.museums.flatMap(museum=>museum.entrance?[`${museum.entrance.lat},${museum.entrance.lng}`]:[]);
  expect(new Set(points).size).toBe(points.length);
});

it('assigns the verified districts, including the Old Town pair from the card (#4676)',()=>{
  const old=parsed.districts.find(district=>district.name==='Stare Miasto')!.number;
  expect(old).toBe(1);
  expect(named('Zamek Królewski na Wawelu').district?.number).toBe(old);
  expect(named('Podziemia Rynku').district?.number).toBe(old);
  expect(parsed.museums.filter(museum=>!museum.district).map(museum=>museum.title)).toEqual([
    'KL Płaszów','MNK Arsenał','Krakowska Huta Szkła','Galeria-Pracownia Tadeusza Kantora',
  ]);
});

it('gives the page exactly the checked places without the evidence',()=>{
  expect(compact).toEqual(JSON.parse(JSON.stringify(compactMuseumPlaces(parsed))));
});

it('rejects a point outside Krakow, a foreign source, a shifted number and an unlisted district',()=>{
  const broken=(change:(copy:any)=>void)=>{const copy=JSON.parse(JSON.stringify(places));change(copy);return museumPlacesSchema.safeParse(copy).success;};
  expect(broken(()=>{})).toBe(true);
  expect(broken(copy=>{copy.museums[0].entrance.lat=19.9;})).toBe(false);
  expect(broken(copy=>{copy.museums[0].entrance.sourceUrl='https://example.com/1';})).toBe(false);
  expect(broken(copy=>{copy.museums[1].number=3;})).toBe(false);
  expect(broken(copy=>{copy.museums[0].district.number=3;})).toBe(false);
});
