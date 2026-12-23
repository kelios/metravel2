import type { SupportedLocale } from '@/i18n/config'
import type { TravelFilters } from './useTravelFilters'

type Resource = 'boot' | 'point' | 'countries'
type Status = 'idle' | 'pending' | 'ready' | 'error'
type Request = { id: number; resource: Resource; visible: boolean; pointVersion: number; countriesVersion: number }

export type TravelFiltersMachine = {
  locale: SupportedLocale
  generation: number
  data: TravelFilters
  error: Error | null
  statuses: Record<Resource, Status>
  requests: readonly Request[]
  nextId: number
  latestPoint: number
  latestCountries: number
  pointVersion: number
  countriesVersion: number
  lastForced: number
  expectedBoot: boolean
  pointStep: number | null
  countryStep: number | null
}

type Scope = {generation:number; id:number}
type Action =
  | {type:'locale'; locale:SupportedLocale; data:TravelFilters; expectedBoot:boolean}
  | {type:'start'; resource:Resource; visible:boolean}
  | ({type:'boot'; data:TravelFilters} & Scope)
  | ({type:'point'; data:TravelFilters['categoryTravelAddress']} & Scope)
  | ({type:'countries'; data:TravelFilters['countries']} & Scope)
  | ({type:'error'; error:Error} & Scope)
  | ({type:'forced'; now:number} & Scope)
  | ({type:'finish'} & Scope)
  | {type:'step'; resource:'point'|'countries'; step:number|null}

export function initialTravelFiltersMachine(locale:SupportedLocale,data:TravelFilters,expectedBoot:boolean,generation=0):TravelFiltersMachine {
  return {locale,generation,data,error:null,statuses:{boot:'idle',point:'idle',countries:'idle'},requests:[],
    nextId:1, latestPoint:0,latestCountries:0,pointVersion:0,countriesVersion:0,lastForced:0,
    expectedBoot,pointStep:null,countryStep:null}
}

export const hasTravelFilterRequest = (state:TravelFiltersMachine, resource:Resource) => state.requests.some(request=>request.resource===resource)
export const isTravelFiltersLoading = (state:TravelFiltersMachine) => state.expectedBoot || state.requests.some(request=>request.visible)

/** One lifecycle owner: callbacks retain a generation and request ID, while
 * resource writes carry their own version so successful fresh point/country
 * data cannot be overwritten by a slow initial dictionary response. */
export function travelFiltersReducer(state:TravelFiltersMachine, action:Action):TravelFiltersMachine {
  if (action.type==='locale') return action.locale===state.locale ? state
    : initialTravelFiltersMachine(action.locale,action.data,action.expectedBoot,state.generation+1)
  if (action.type==='step') {
    const field = action.resource==='point' ? 'pointStep' : 'countryStep'
    return state[field]===action.step ? state : {...state,[field]:action.step}
  }
  if (action.type==='start') {
    const request:Request={id:state.nextId,resource:action.resource,visible:action.visible,
      pointVersion:state.pointVersion,countriesVersion:state.countriesVersion}
    return {...state,nextId:state.nextId+1,requests:[...state.requests,request],
      statuses:{...state.statuses,[action.resource]:'pending'},
      expectedBoot:action.resource==='boot'?false:state.expectedBoot,
      error:action.resource==='boot'?null:state.error,
      latestPoint:action.resource==='point'?request.id:state.latestPoint,
      latestCountries:action.resource==='countries'?request.id:state.latestCountries}
  }
  if(action.generation!==state.generation) return state
  const request = state.requests.find(item=>item.id===action.id)
  if(!request)return state
  const latest = request.resource==='point' ? request.id===state.latestPoint
    : request.resource==='countries'?request.id===state.latestCountries:true
  if(action.type==='finish') {
    const requests=state.requests.filter(item=>item.id!==request.id)
    const sameResource=requests.some(item=>item.resource===request.resource)
    const statuses=state.statuses[request.resource]==='pending' && !sameResource
      ? {...state.statuses,[request.resource]:'idle' as const}:state.statuses
    return {...state,requests,statuses}
  }
  if(!latest)return state
  if(action.type==='forced')return request.resource==='point'?{...state,lastForced:action.now}:state
  if(action.type==='error')return {...state,statuses:{...state.statuses,[request.resource]:'error'},
    error:request.resource==='boot'?action.error:state.error}
  if(action.type==='point' && request.resource==='point')return {...state,
    data:{...state.data,categoryTravelAddress:action.data},pointVersion:state.pointVersion+1,statuses:{...state.statuses,point:'ready'}}
  if(action.type==='countries' && request.resource==='countries')return {...state,
    data:{...state.data,countries:action.data},countriesVersion:state.countriesVersion+1,statuses:{...state.statuses,countries:'ready'}}
  if(action.type==='boot' && request.resource==='boot')return {...state,
    data:{...action.data,
      categoryTravelAddress:request.pointVersion===state.pointVersion?action.data.categoryTravelAddress:state.data.categoryTravelAddress,
      countries:request.countriesVersion===state.countriesVersion?action.data.countries:state.data.countries},
    statuses:{...state.statuses,boot:'ready'}}
  return state
}
