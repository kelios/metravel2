const fs=require('node:fs');
const path=require('node:path');

/** What the page needs from the evidence: [district or 0, latitude?, longitude?] by museum number. */
function compactMuseumPlaces({bookId,revision,attribution,attributionUrl,districts,museums}){
  return {
    bookId,revision,attribution,attributionUrl,
    districts:Object.fromEntries(districts.map(({number,name})=>[number,name])),
    places:museums.map(({district,entrance})=>[district?.number??0,...(entrance?[entrance.lat,entrance.lng]:[])]),
  };
}
module.exports={compactMuseumPlaces};

if(require.main===module){
  const folder=path.resolve(__dirname,'../../data/travelBooks/museumPassports');
  const evidence=JSON.parse(fs.readFileSync(path.join(folder,'krakow-places.json'),'utf8'));
  fs.writeFileSync(path.join(folder,'krakow-places.compact.json'),`${JSON.stringify(compactMuseumPlaces(evidence))}\n`);
}
