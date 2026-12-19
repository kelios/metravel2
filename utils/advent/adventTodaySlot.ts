import { HEADER_LAYOUT_BREAKPOINTS } from '@/components/layout/headerLayoutContract'

/** Document-local marker applied before the first Advent paint. */
export function buildAdventTodaySlotScript(doorDates: readonly string[], allowDevOverride = false): string {
  const validDates = doorDates.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
  return `(function(){
    var now=new Date();
    if(${allowDevOverride}){
      var raw=new URLSearchParams(location.search).get('today');
      if(raw&&/^\\d{4}-\\d{2}-\\d{2}$/.test(raw)){
        var d=raw.split('-').map(Number);
        var override=new Date(d[0],d[1]-1,d[2],12);
        if(!isNaN(override.getTime()))now=override;
      }
    }
    function pad(n){return n<10?'0'+n:String(n)}
    var iso=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate());
    if(${JSON.stringify(validDates)}.indexOf(iso)!==-1)document.documentElement.setAttribute('data-advent-today-slot','true');
  })();`
}

const slot = '[data-bp-layout="advent-screen-todayBar"]'
const reserve = `html[data-advent-today-slot="true"] ${slot}:not([data-advent-calendar-ready]),${slot}:has([data-testid="advent-today-bar"])`
// The same minimum constrains both the empty first frame and the translated bar.
// At narrow widths the rules need extra lines; rem units also follow text zoom.
export const ADVENT_TODAY_SLOT_CSS = `@media(max-width:${HEADER_LAYOUT_BREAKPOINTS.mobileContext - 0.02}px){${reserve}{min-block-size:9rem}}@media(max-width:359px){${reserve}{min-block-size:10rem}}`
