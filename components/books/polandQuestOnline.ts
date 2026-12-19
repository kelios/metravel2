import {buildQuestPath} from '@/utils/routePaths';

// Canonical city IDs read from the 37 public Russian quest pages, checked 2026-12-18.
// The printed edition uses city aliases; its QR URLs and publication metadata stay unchanged.
const cityByStop=new Map<string,number>([
  ['krakow-dragon',1],
  ['pakocim-voices',1],
  ['warsaw-syrenka',10],
  ['wroclaw-gnomes',21],
  ['gdansk-amber',22],
  ['poznan-goats',23],
  ['torun-copernicus',24],
  ['lublin-old-town',25],
  ['krakow-kazimierz',1],
  ['krakow-podgorze',1],
  ['krakow-nowahuta',1],
  ['bialystok-zamenhof',31],
  ['swiety-krzyz-lysa-gora',73],
  ['ojcow-lokietek',74],
  ['niedzica-skarb-inkow',75],
  ['zakopane-spiacy-rycerze',76],
  ['kruszwica-mysia-wieza',77],
  ['karpacz-duch-gor',78],
  ['leczyca-boruta',79],
  ['malbork-marienburg',84],
  ['kazimierz-dolny-kogut',85],
  ['sleza-swieta-gora',86],
  ['bielsko-biala-cartoon-vienna',100],
  ['szklarska-poreba-glass-town',101],
  ['krakow-bike-tyniec',1],
  ['krakow-bike-pradnik',1],
  ['krakow-bike-wanda',1],
  ['krakow-kids-dragon-keeper',1],
  ['warsaw-kids-bazyliszek',10],
  ['wroclaw-kids-gnome-service',21],
  ['lodz-murals',104],
  ['gniezno-white-eagle',105],
  ['sasino-stilo',106],
  ['hel-jurata-amber',107],
  ['hel-fishermen',107],
  ['jaworzno-grodek',127],
  ['krakow-zakrzowek',1],
]);

export function polandQuestOnlinePath(bookSlug:string|undefined,stopId:string){
  const city=bookSlug==='poland-quests-1'?cityByStop.get(stopId):undefined;
  return city===undefined?null:buildQuestPath(city,stopId);
}
