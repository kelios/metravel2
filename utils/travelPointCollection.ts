/** Verified editorial exception: the Kraków guide describes several alternative day plans.
 * Its public points are an inventory with no structured day grouping; do not infer one
 * continuous route or derive day ranges from point order. (#4018)
 */
export const isTravelPointCollection = (travel: {id?:number|string;slug?:string|null}): boolean =>
  String(travel.id)==='568' &&
  travel.slug==='krakov-putevoditel-po-mestam-chto-posmotret-v-gorode-i-gde-guliat'
