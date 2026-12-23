import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import Button from '@/components/ui/Button'
import { confirmAction } from '@/utils/confirmAction'
import CatalogPresetsPanel from '@/components/listTravel/planning/CatalogPresetsPanel'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'

let mockOwner: string | null = null
let mockGeneration = 1
let mockTransition = 0
let mockTransitionBlocked = false
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => mockGeneration,
  useAuthStore: { getState: () => ({ authReady: true, isAuthenticated: mockOwner !== null, userId: mockOwner }) } }))
jest.mock('@/utils/authTransition', () => ({ getAuthTransitionRevision: () => mockTransition, isAuthTransitionBlocked: () => mockTransitionBlocked }))
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => 1 }))
jest.mock('@/i18n/LocaleProvider', () => ({ useTranslation: () => ({ t: (key:string, options?: {name?: string})=>options?.name ? key + ': ' + options.name : key }) }))
jest.mock('@/components/ui/Button', () => ({ __esModule:true, default: jest.fn(({label, accessibilityLabel, onPress, disabled}: any) => {
  const {Pressable,Text}=require('react-native'); return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} disabled={disabled}><Text>{label}</Text></Pressable>
}) }))
jest.mock('@/utils/confirmAction', () => ({ confirmAction: jest.fn() }))
const mockConfirm = confirmAction as jest.MockedFunction<typeof confirmAction>
const key = (name:string)=>`homeStatic:catalogPlanning.${name}`
const mockButton = Button as unknown as jest.Mock
// RNTL 14 exposes host elements only. Capture the exact onPress supplied to
// the rendered mock composite, not an event fired on a later host instance.
const retainedPress = (label: string): (() => void) => {
  expect(screen.getByRole('button', {name: label})).toBeTruthy()
  const props = mockButton.mock.calls.slice().reverse().find(([value]) => (value.accessibilityLabel ?? value.label) === label)?.[0]
  expect(props?.onPress).toEqual(expect.any(Function))
  return props.onPress
}
const press = async (label:string)=> { await fireEvent.press(screen.getByRole('button',{name:label})) }
beforeEach(async()=>{mockOwner=null;mockGeneration=1;mockTransition=0;mockTransitionBlocked=false;mockConfirm.mockReset();mockButton.mockClear();await AsyncStorage.clear()})
it('explicit save, remount and apply, edit, separate account; no guest adoption (#4571)',async()=>{
  const onApply=jest.fn()
  let view=await render(<CatalogPresetsPanel sessionKey={getCatalogMatchScopeKey()} owner={null} filter={{countries:[2]}} search="Kraków" onApply={onApply}/>)
  await press(key('presets'))
  await waitFor(()=>expect(screen.getByLabelText(key('presetName'))).toBeTruthy())
  await fireEvent.changeText(screen.getByLabelText(key('presetName')),'Weekend')
  await press(key('save'))
  await waitFor(()=>expect(screen.getByText('Weekend')).toBeTruthy())
  await view.unmount()
  view=await render(<CatalogPresetsPanel sessionKey={getCatalogMatchScopeKey()} owner={null} filter={{countries:[3]}} search="new" onApply={onApply}/>)
  await press(key('presets'))
  await waitFor(()=>expect(screen.getByText('Weekend')).toBeTruthy())
  await press(`${key('apply')}: Weekend`)
  expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ filters:{countries:[2]}, search:'Kraków' }))
  await press(`${key('edit')}: Weekend`)
  await fireEvent.changeText(screen.getByLabelText(key('presetName')),'New weekend')
  await press(key('update'))
  await waitFor(()=>expect(screen.getByText('New weekend')).toBeTruthy())
  await view.unmount()
  mockOwner='42'; mockGeneration++
  await render(<CatalogPresetsPanel sessionKey={getCatalogMatchScopeKey()} owner="42" filter={{}} search="" onApply={onApply}/>)
  await press(key('presets'))
  await waitFor(()=>expect(screen.getByLabelText(key('presetName'))).toBeTruthy())
  expect(screen.queryByText('New weekend')).toBeNull()
  expect(await AsyncStorage.getItem('catalog-presets:v1:user:42')).toBeNull()
})


it('rejects a stale whole-list edit when another tab saved a newer revision', async () => {
  const onApply=jest.fn()
  await render(<CatalogPresetsPanel sessionKey={getCatalogMatchScopeKey()} owner={null} filter={{countries:[2]}} search="Kraków" onApply={onApply}/>)
  await press(key('presets'))
  await waitFor(()=>expect(screen.getByLabelText(key('presetName'))).toBeTruthy())
  const newer = JSON.stringify({ version: 1, presets: [{ id:'another', name:'Another tab', filters:{countries:[3]}, search:'' }] })
  await AsyncStorage.setItem('catalog-presets:v1:guest', newer)
  await fireEvent.changeText(screen.getByLabelText(key('presetName')),'My stale copy')
  await press(key('save'))
  await waitFor(()=>expect(screen.getByText(key('presetConflict'))).toBeTruthy())
  expect(await AsyncStorage.getItem('catalog-presets:v1:guest')).toBe(newer)
})


it('ignores retained apply/edit/remove/save after close and same-owner reload of newer rows', async () => {
  const onApply = jest.fn()
  const original = JSON.stringify({ version: 1, presets: [{ id:'old', name:'Old list', filters:{countries:[2]}, search:'old' }] })
  const newer = JSON.stringify({ version: 1, presets: [{ id:'new', name:'New list', filters:{countries:[3]}, search:'new' }] })
  await AsyncStorage.setItem('catalog-presets:v1:guest', original)
  await render(<CatalogPresetsPanel sessionKey={getCatalogMatchScopeKey()} owner={null} filter={{countries:[4]}} search="fixture" onApply={onApply}/>);
  await press(key('presets'))
  await waitFor(()=>expect(screen.getByText('Old list')).toBeTruthy())
  await fireEvent.changeText(screen.getByLabelText(key('presetName')), 'Old edit')
  const oldApply = retainedPress(`${key('apply')}: Old list`), oldEdit = retainedPress(`${key('edit')}: Old list`)
  const oldRemove = retainedPress(`${key('remove')}: Old list`), oldSave = retainedPress(key('save'))
  await press(key('presets'))
  await AsyncStorage.setItem('catalog-presets:v1:guest', newer)
  await press(key('presets'))
  await waitFor(()=>expect(screen.getByText('New list')).toBeTruthy())
  await act(async()=>{oldApply(); oldEdit(); oldRemove(); oldSave()})
  expect(onApply).not.toHaveBeenCalled()
  expect(mockConfirm).not.toHaveBeenCalled()
  expect(await AsyncStorage.getItem('catalog-presets:v1:guest')).toBe(newer)
  await press(`${key('apply')}: New list`)
  expect(onApply).toHaveBeenCalledWith(expect.objectContaining({id:'new'}))
})


it('rejects a retained Save after the current filter and search change, while the new Save records exact new conditions', async () => {
  const onApply = jest.fn(), sessionKey = getCatalogMatchScopeKey()
  const first = { countries: [2] }, second = { countries: [3] }
  const view = await render(<CatalogPresetsPanel sessionKey={sessionKey} owner={null} filter={first} search="A" onApply={onApply}/>);
  await press(key('presets'))
  await waitFor(()=>expect(screen.getByLabelText(key('presetName'))).toBeTruthy())
  await fireEvent.changeText(screen.getByLabelText(key('presetName')), 'Weekend')
  const oldSave = retainedPress(key('save'))
  await view.rerender(<CatalogPresetsPanel sessionKey={sessionKey} owner={null} filter={second} search="B" onApply={onApply}/>);
  await act(async()=>{oldSave()})
  expect(await AsyncStorage.getItem('catalog-presets:v1:guest')).toBeNull()
  await press(key('save'))
  await waitFor(()=>expect(screen.getByText('Weekend')).toBeTruthy())
  const stored = JSON.parse((await AsyncStorage.getItem('catalog-presets:v1:guest'))!)
  expect(stored).toMatchObject({ version: 1, presets: [{ name: 'Weekend', filters: { countries: [3] }, search: 'B' }] })
  expect(stored.presets).toHaveLength(1)
})

it('confirms the named local preset, leaves it on cancel, and removes only that row after confirmation', async () => {
  const storageKey = 'catalog-presets:v1:guest'
  const other = {id:'other', name:'Other', filters:{countries:[3]}, search:''}
  const original = JSON.stringify({version:1,presets:[{id:'one',name:'One',filters:{countries:[2]},search:''},other]})
  await AsyncStorage.setItem(storageKey, original)
  await render(<CatalogPresetsPanel sessionKey={getCatalogMatchScopeKey()} owner={null} filter={{}} search="" onApply={jest.fn()}/>)
  await press(key('presets'))
  await waitFor(()=>expect(screen.getByText('One')).toBeTruthy())
  mockConfirm.mockResolvedValueOnce(false)
  await press(`${key('remove')}: One`)
  expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({title:key('remove'),message:key('removeConfirm') + ': One',confirmText:key('remove'),cancelText:key('cancel')}))
  expect(await AsyncStorage.getItem(storageKey)).toBe(original)
  mockConfirm.mockResolvedValueOnce(true)
  await press(`${key('remove')}: One`)
  await waitFor(()=>expect(screen.queryByText('One')).toBeNull())
  expect(JSON.parse((await AsyncStorage.getItem(storageKey))!).presets).toEqual([other])
})

it('rejects confirmation after the stored list changed while the question was open', async () => {
  const storageKey = 'catalog-presets:v1:guest'
  const original = JSON.stringify({version:1,presets:[{id:'one',name:'One',filters:{},search:''}]})
  const newer = JSON.stringify({version:1,presets:[{id:'one',name:'Edited in another tab',filters:{},search:''}]})
  await AsyncStorage.setItem(storageKey, original)
  let resolve!: (value:boolean)=>void
  mockConfirm.mockImplementationOnce(()=>new Promise(r=>{resolve=r}))
  await render(<CatalogPresetsPanel sessionKey={getCatalogMatchScopeKey()} owner={null} filter={{}} search="" onApply={jest.fn()}/>)
  await press(key('presets'))
  await waitFor(()=>expect(screen.getByText('One')).toBeTruthy())
  await press(`${key('remove')}: One`)
  await AsyncStorage.setItem(storageKey,newer)
  await act(async()=>resolve(true))
  await waitFor(()=>expect(screen.getByText(key('presetConflict'))).toBeTruthy())
  expect(await AsyncStorage.getItem(storageKey)).toBe(newer)
})

it.each(['same owner','different owner'])('rejects a late accepted confirmation across a %s session rotation without writing', async (rotation) => {
  mockOwner='42'
  const storageKey = 'catalog-presets:v1:user:42'
  const original = JSON.stringify({version:1,presets:[{id:'one',name:'One',filters:{},search:''}]})
  await AsyncStorage.setItem(storageKey, original)
  let resolve!: (value:boolean)=>void
  mockConfirm.mockImplementationOnce(()=>new Promise(r=>{resolve=r}))
  await render(<CatalogPresetsPanel sessionKey={getCatalogMatchScopeKey()} owner="42" filter={{}} search="" onApply={jest.fn()}/>)
  await press(key('presets'))
  await waitFor(()=>expect(screen.getByText('One')).toBeTruthy())
  await press(`${key('remove')}: One`)
  mockGeneration++
  if (rotation === 'different owner') mockOwner='43'
  await act(async()=>resolve(true))
  expect(await AsyncStorage.getItem(storageKey)).toBe(original)
  expect(screen.getByText('One')).toBeTruthy()
  expect(await AsyncStorage.getItem('catalog-presets:v1:user:43')).toBeNull()
})

it('accepts batched name input in one committed view while retiring the old Save action', async () => {
  const storageKey = 'catalog-presets:v1:guest';
  await render(<CatalogPresetsPanel sessionKey={getCatalogMatchScopeKey()} owner={null} filter={{countries:[2]}} search="Kraków" onApply={jest.fn()}/>)
  await press(key('presets'))
  await waitFor(() => expect(screen.getByLabelText(key('presetName'))).toBeTruthy())
  await fireEvent.changeText(screen.getByLabelText(key('presetName')), 'Old name')
  const oldSave = retainedPress(key('save'))
  const change = screen.getByLabelText(key('presetName')).props.onChangeText as (value:string)=>void
  await act(async () => { change('New nam'); oldSave(); change('New name') })
  expect(screen.getByLabelText(key('presetName')).props.value).toBe('New name')
  expect(await AsyncStorage.getItem(storageKey)).toBeNull()
  await press(key('save'))
  await waitFor(() => expect(screen.getByText('New name')).toBeTruthy())
  expect(JSON.parse((await AsyncStorage.getItem(storageKey))!).presets[0]).toMatchObject({name:'New name',filters:{countries:[2]},search:'Kraków'})
})
