import data from '@/data/travelBooks/release-changes.json'
import type { PublishedBook } from './publication'

type ChangeCounts = { added:number; removed:number; changed:number }
type ReleaseComparison = {
  files:ChangeCounts;preview:ChangeCounts;stickers:'none'|'identical'|'unverified';
}
type ReleaseChange = {
  bookId:string;revision:string;previousRevision:string;date:string;
  note:'photo-reissue'|'osm-credits'|null;stops:ChangeCounts;bodyPagesBefore:number;bodyPagesAfter:number;
  profiles:Partial<Record<string,ReleaseComparison>>;
}
const changes=data.changes as ReleaseChange[]
/** Never reuse a previous release note for a newly published unmatched edition. */
export function bookReleaseChange(book:Pick<PublishedBook,'id'|'revision'>,profileId:string){
  const change=changes.find(item=>item.bookId===book.id&&item.revision===book.revision)
  const comparison=change?.profiles[profileId]
  return change&&comparison?{change,comparison}:null
}
