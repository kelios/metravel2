import React from 'react'
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react-native'
import PublicTravelSeriesPanel from '@/components/travel/series/PublicTravelSeriesPanel'
import MyTravelSeriesPanel from '@/components/travel/series/MyTravelSeriesPanel'
import {fetchPublicTravelSeries,fetchMyTravelSeries,sendSeriesCommand,reportTravelSeries} from '@/api/travelSeries'
import {confirmAction} from '@/utils/confirmAction'
import {ApiError} from '@/api/clientErrors'
import Button from '@/components/ui/Button'

const mockScopeA:{owner:string|null;key:string;isCurrent:()=>boolean}={owner:'900001',key:'A1',isCurrent:()=>true}
let mockScope=mockScopeA
const mockLoad=jest.fn(async()=>{})
const mockPicker={myTravels:[{id:900002,name:'First fixture',publication_status:'published',publish:true,moderation:true,travel_image_thumb_url:''},
  {id:900003,name:'Second fixture',publication_status:'published',publish:true,moderation:true,travel_image_thumb_url:''}],load:mockLoad,hasMore:false,isLoading:false,isLoadingMore:false,error:null,nextPageError:null,retryNextPage:jest.fn(),loadMore:jest.fn()}
jest.mock('@/hooks/useTravelSeriesScope',()=>({useTravelSeriesScope:(active:boolean)=>active?mockScope:null}))
jest.mock('@/hooks/useMyTravels',()=>({useMyTravels:()=>mockPicker}))
jest.mock('@/utils/confirmAction',()=>({confirmAction:jest.fn()}))
jest.mock('@/components/ui/Button',()=>{
  const actual=jest.requireActual('@/components/ui/Button')
  const ReactRuntime=require('react')
  return {...actual,__esModule:true,default:jest.fn((props:unknown)=>ReactRuntime.createElement(actual.default,props))}
})
jest.mock('@/api/travelSeries',()=>({...jest.requireActual('@/api/travelSeries'),fetchPublicTravelSeries:jest.fn(),fetchMyTravelSeries:jest.fn(),sendSeriesCommand:jest.fn(),reportTravelSeries:jest.fn()}))
jest.mock('@/components/ui/LinkPressable',()=>({__esModule:true,default:({children,href}:any)=>{const {Text}=require('react-native');return <Text accessibilityRole="link" accessibilityLabel={String(href)}>{children}</Text>}}))
const id='00000000-0000-4000-8000-000000000001'
const draft={id,title:'Fixture series',version:1,published:false,travel_ids:[900002,900003],cover_travel_id:null}
const series={id,title:'Fixture series',author_id:900001,cover_url:null,members:[
  {id:900002,title:'First fixture',slug:'first-fixture',url:'/travels/first-fixture',previous_id:null,next_id:900003},
  {id:900003,title:'Second fixture',slug:'second-fixture',url:'/travels/second-fixture',previous_id:900002,next_id:null},
]}
beforeEach(()=>{jest.clearAllMocks();mockScope=mockScopeA})
it('renders the current visible sequence and links, not a fictional hidden stage',async()=>{
  jest.mocked(fetchPublicTravelSeries).mockResolvedValue({results:[series],next_after:null})
  await render(<PublicTravelSeriesPanel kind="travel" id={900002}/>)
  await screen.findByText('Fixture series')
  expect(screen.getAllByRole('link',{name:'/travels/second-fixture'})).toHaveLength(2)
  expect(screen.queryByRole('link',{name:'/travels/first-fixture'})).toBeNull()
})
it('late A response cannot paint after committed viewer-B remount',async()=>{
  let finish!:(value:{results:typeof series[];next_after:null})=>void
  jest.mocked(fetchPublicTravelSeries).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve})).mockResolvedValueOnce({results:[],next_after:null})
  const view=await render(<PublicTravelSeriesPanel kind="author" id={900001}/>)
  await waitFor(()=>expect(fetchPublicTravelSeries).toHaveBeenCalledTimes(1))
  mockScope={owner:'900004',key:'B1',isCurrent:()=>true}
  await view.rerender(<PublicTravelSeriesPanel kind="author" id={900001}/>)
  await waitFor(()=>expect(fetchPublicTravelSeries).toHaveBeenCalledTimes(2))
  await act(async()=>finish({results:[series],next_after:null}))
  expect(screen.queryByText('Fixture series')).toBeNull()
})
it('order editing is local until explicit draft save, and conflict preserves form',async()=>{
  jest.mocked(fetchMyTravelSeries).mockResolvedValue([draft])
  jest.mocked(sendSeriesCommand).mockRejectedValueOnce(new ApiError(409,'fixture conflict'))
  await render(<MyTravelSeriesPanel active onClose={jest.fn()}/>)
  await screen.findByText('Fixture series')
  await fireEvent.press(screen.getByText('Редактировать'))
  await waitFor(()=>expect(mockLoad).toHaveBeenCalled())
  await fireEvent.press(screen.getByLabelText('Переместить выше: Second fixture'))
  expect(sendSeriesCommand).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByText('Сохранить черновик'))
  await waitFor(()=>expect(sendSeriesCommand).toHaveBeenCalledWith({kind:'replace',id,version:1,draft:{title:'Fixture series',travel_ids:[900003,900002],cover_travel_id:null}},expect.anything(),expect.anything()))
  await waitFor(()=>expect(screen.getAllByText(/Серия изменилась/).length).toBeGreaterThan(0))
  expect(screen.queryByLabelText('Название серии')).toBeNull()
  await fireEvent.press(screen.getByText('Обновить список'))
  await screen.findByLabelText('Название серии')
  expect(screen.getByLabelText('Название серии').props.value).toBe('Fixture series')
  expect(screen.getByText('1. Second fixture')).toBeTruthy()
  expect(confirmAction).not.toHaveBeenCalled()
})

it.each([401,403,409])('hides warm public series on definitive next-page %s and retries from the start',async status=>{
  const rows=Array.from({length:20},(_,i)=>({...series,id:`00000000-0000-4000-8000-${(i+1).toString().padStart(12,'0')}` ,title:`Series ${i+1}`}))
  jest.mocked(fetchPublicTravelSeries).mockResolvedValueOnce({results:rows,next_after:rows[19].id}).mockRejectedValueOnce(new ApiError(status,'denied')).mockResolvedValueOnce({results:[],next_after:null})
  await render(<PublicTravelSeriesPanel kind="author" id={900001}/>)
  await screen.findByText('Series 1')
  await fireEvent.press(screen.getByText('Показать ещё'))
  await screen.findByText('Не удалось загрузить серии маршрутов.')
  expect(screen.queryByText('Series 1')).toBeNull()
  await fireEvent.press(screen.getByText('Повторить'))
  await waitFor(()=>expect(fetchPublicTravelSeries).toHaveBeenLastCalledWith({kind:'author',id:900001},null,expect.anything(),expect.anything()))
})
it.each([401,403])('definitive private %s hides warm inventory until explicit successful reload',async status=>{
  jest.mocked(fetchMyTravelSeries).mockResolvedValue([draft])
  jest.mocked(confirmAction).mockResolvedValue(true)
  jest.mocked(sendSeriesCommand).mockRejectedValueOnce(new ApiError(status,'denied'))
  await render(<MyTravelSeriesPanel active onClose={jest.fn()}/>)
  await screen.findByText('Fixture series')
  await fireEvent.press(screen.getByText('Опубликовать'))
  await screen.findByText('Не удалось сохранить серию. Проверьте выбранные маршруты и обложку.')
  expect(screen.queryByText('Fixture series')).toBeNull()
  expect(screen.queryByText('Редактировать')).toBeNull()
  await fireEvent.press(screen.getByText('Обновить список'))
  await screen.findByText('Fixture series')
})
it('same-owner tab close during deferred confirm cannot dispatch publication',async()=>{
  jest.mocked(fetchMyTravelSeries).mockResolvedValue([draft])
  let confirm!:(value:boolean)=>void
  jest.mocked(confirmAction).mockImplementationOnce(()=>new Promise(resolve=>{confirm=resolve}))
  const view=await render(<MyTravelSeriesPanel active onClose={jest.fn()}/>)
  await screen.findByText('Fixture series')
  await fireEvent.press(screen.getByText('Опубликовать'))
  await waitFor(()=>expect(confirmAction).toHaveBeenCalledTimes(1))
  await view.rerender(<MyTravelSeriesPanel active={false} onClose={jest.fn()}/>)
  await act(async()=>confirm(true))
  expect(sendSeriesCommand).not.toHaveBeenCalled()
})
it('same-owner public scope close/remount drops late previous visit result',async()=>{
  let finish!:(value:{results:typeof series[];next_after:null})=>void
  jest.mocked(fetchPublicTravelSeries).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve})).mockResolvedValueOnce({results:[],next_after:null})
  const view=await render(<PublicTravelSeriesPanel kind="author" id={900001}/>)
  await waitFor(()=>expect(fetchPublicTravelSeries).toHaveBeenCalledTimes(1))
  await view.rerender(<PublicTravelSeriesPanel kind="author" id={900001} active={false}/>)
  await view.rerender(<PublicTravelSeriesPanel kind="author" id={900001}/>)
  await waitFor(()=>expect(fetchPublicTravelSeries).toHaveBeenCalledTimes(2))
  await act(async()=>finish({results:[series],next_after:null}))
  expect(screen.queryByText('Fixture series')).toBeNull()
})

it('reports a visible UUID only after explicit reason and submit, with the committed reader owner', async()=>{
  mockScope={owner:'900004',key:'B1',isCurrent:()=>true}
  jest.mocked(fetchPublicTravelSeries).mockResolvedValue({results:[series],next_after:null})
  jest.mocked(reportTravelSeries).mockResolvedValue(undefined)
  await render(<PublicTravelSeriesPanel kind="travel" id={900002}/>)
  await screen.findByText('Fixture series')
  await fireEvent.press(screen.getByTestId('series-report-open'))
  expect(reportTravelSeries).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByTestId('series-report-reason-spam'))
  await fireEvent.changeText(screen.getByTestId('series-report-comment'),'Synthetic report')
  await fireEvent.press(screen.getByTestId('series-report-submit'))
  await waitFor(()=>expect(reportTravelSeries).toHaveBeenCalledWith(id,'spam','Synthetic report',expect.objectContaining({owner:'900004'}),expect.anything()))
  await screen.findByText('Жалоба отправлена')
})
it('closing a deferred report retires its dispatch and suppresses late success; guest sees only sign-in', async()=>{
  mockScope={owner:'900004',key:'B1',isCurrent:()=>true}
  jest.mocked(fetchPublicTravelSeries).mockResolvedValue({results:[series],next_after:null})
  let finish!:()=>void
  jest.mocked(reportTravelSeries).mockImplementationOnce(()=>new Promise<void>(resolve=>{finish=resolve}))
  const view=await render(<PublicTravelSeriesPanel kind="author" id={900001}/>)
  await screen.findByText('Fixture series')
  await fireEvent.press(screen.getByTestId('series-report-open'))
  await fireEvent.press(screen.getByTestId('series-report-reason-spam'))
  await fireEvent.press(screen.getByTestId('series-report-submit'))
  await waitFor(()=>expect(reportTravelSeries).toHaveBeenCalledTimes(1))
  const [, , ,captured,signal]=jest.mocked(reportTravelSeries).mock.calls[0]
  await fireEvent.press(screen.getByTestId('series-report-close'))
  expect(signal.aborted).toBe(true);expect(captured.isCurrent()).toBe(false)
  await act(async()=>finish())
  expect(screen.queryByText('Жалоба отправлена')).toBeNull()
  mockScope={owner:null,key:'guest',isCurrent:()=>true}
  await view.rerender(<PublicTravelSeriesPanel kind="author" id={900001}/>)
  await screen.findByText('Fixture series')
  expect(screen.queryByTestId('series-report-open')).toBeNull()
  expect(screen.getByText(/Войти.*Пожаловаться/)).toBeTruthy()
  expect(reportTravelSeries).toHaveBeenCalledTimes(1)
})


it('retires accepted create callback, including after opening and editing a new same-owner draft',async()=>{
  jest.mocked(fetchMyTravelSeries).mockResolvedValue([])
  jest.mocked(sendSeriesCommand).mockResolvedValueOnce({...draft,title:'First synthetic',travel_ids:[]})
    .mockResolvedValueOnce({...draft,id:'00000000-0000-4000-8000-000000000002',title:'Second synthetic',travel_ids:[]})
  await render(<MyTravelSeriesPanel active onClose={jest.fn()}/>)
  await screen.findByText('Новая серия')
  await fireEvent.press(screen.getByText('Новая серия'))
  const titleInput=screen.getByLabelText('Название серии')
  const onChangeText=titleInput.props.onChangeText as (value:string)=>void
  await act(async()=>{onChangeText('First syntheti');onChangeText('First synthetic')})
  expect(screen.getByLabelText('Название серии').props.value).toBe('First synthetic')
  // Capture the actual parent callback from the real Button wrapper before saving.
  const buttonCalls=jest.mocked(Button).mock.calls
  const retained=buttonCalls.filter(([props])=>props.label==='Сохранить черновик'&&!props.disabled).at(-1)?.[0].onPress as (()=>void)|undefined
  expect(retained).toBeDefined()
  await fireEvent.press(screen.getByText('Сохранить черновик'))
  await screen.findByText('First synthetic')
  await act(async()=>retained?.())
  expect(sendSeriesCommand).toHaveBeenCalledTimes(1)
  await fireEvent.press(screen.getByText('Новая серия'))
  await fireEvent.changeText(screen.getByLabelText('Название серии'),'Second synthetic')
  await act(async()=>retained?.())
  expect(sendSeriesCommand).toHaveBeenCalledTimes(1)
  await fireEvent.press(screen.getByText('Сохранить черновик'))
  await screen.findByText('Second synthetic')
  expect(sendSeriesCommand).toHaveBeenCalledTimes(2)
  expect(sendSeriesCommand).toHaveBeenLastCalledWith({kind:'create',draft:{title:'Second synthetic',travel_ids:[],cover_travel_id:null}},expect.anything(),expect.anything())
})
