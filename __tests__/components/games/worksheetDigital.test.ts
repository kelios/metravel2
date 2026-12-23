import {newNavigatorDraft,parseNavigatorDraft,validWorksheetTime,verifiedNavigator} from '@/components/games/worksheetDigital'
import {parseGameActivityDetail} from '@/components/games/gameActivityDetail'
import {parseWorksheetPayload} from '@/components/games/gameWorksheet'
const base='https://metravel.by/travel-games-media/worksheets-4294-final-01-88d56d32b148'
const a4={url:base+'/shturmanskii-list-a4.pdf',pageCount:1},a5={url:base+'/shturmanskii-list-a5.pdf',pageCount:1}
const activity=parseGameActivityDetail({slug:'shturmanskii-list',kind:'worksheet',edition:1,title:'Navigator',content_locale:'ru',print_locale:'ru',print_url:a4.url,payload:{schemaVersion:1,worksheetType:'navigator',contentLocale:'ru',printVariants:{a4,a5}},bindings:[{target_type:'travel',target_id:'201',travel_slug:'nesvizh-i-mir'},...['5244','5245','5246','5247'].map(id=>({target_type:'point',target_id:id}))]})!
it('matches only exact verified printed route and public source bindings',()=>{
 const payload=parseWorksheetPayload(activity)!
 expect(verifiedNavigator(activity,payload)).toBe(true)
 expect(verifiedNavigator({...activity,bindings:[]},payload)).toBe(false)
 expect(verifiedNavigator(activity,{...payload,printVariants:{...payload.printVariants,a4:{...a4,url:base+'/other-a4.pdf'}}})).toBe(false)
})
it('restores only bounded manual stop/time/rest values, with no GPS or identifiers',()=>{
 const draft=newNavigatorDraft()
 draft.visited[1]=true;draft.forecast[1]='14:05';draft.arrived[1]='14:20';draft.rest='stolbtsy'
 expect(parseNavigatorDraft(JSON.parse(JSON.stringify({...draft,gps:'bad',child:'bad'})))).toEqual(draft)
 expect(validWorksheetTime('24:00')).toBe(false)
 expect(validWorksheetTime('07:60')).toBe(false)
 expect(parseNavigatorDraft({...draft,forecast:['','99:00','','']})).toEqual(newNavigatorDraft())
})

it('tasting preferences have nine optional cells, legal ratings, and local line detection',()=>{
 const {newTastingDraft,parseTastingDraft,tastingLine}=require('@/components/games/worksheetDigital') as typeof import('@/components/games/worksheetDigital')
 const draft=newTastingDraft()
 draft.cells[0]={tasted:true,rating:5};draft.cells[4]={tasted:true,rating:null}
 expect(tastingLine(draft)).toBe(false)
 draft.cells[8]={tasted:true,rating:1}
 expect(tastingLine(draft)).toBe(true)
 expect(parseTastingDraft(JSON.parse(JSON.stringify(draft)))).toEqual(draft)
 expect(parseTastingDraft({cells:[...draft.cells.slice(0,8),{tasted:false,rating:5}]})).toEqual(newTastingDraft())
 expect(parseTastingDraft({cells:[...draft.cells.slice(0,8),{tasted:true,rating:6}]})).toEqual(newTastingDraft())
})
