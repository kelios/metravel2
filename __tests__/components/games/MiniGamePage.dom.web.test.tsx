import type React from 'react'

import { parseGameActivityDetail } from '@/components/games/gameActivityDetail'

let dom: typeof import('@testing-library/react/pure')
let createElement: typeof React.createElement
let MiniGamePage: typeof import('@/components/games/MiniGamePage').default
const mockReport = jest.fn()
const mockComplete = jest.fn()
const mockEvent = jest.fn()
const mockStart=jest.fn()
const mockConfirm = jest.fn()
let mockOwner = 'guest'

jest.mock('@/utils/confirmAction', () => ({ confirmAction: (...args: unknown[]) => mockConfirm(...args) }))

jest.mock('@/utils/gameAnalytics', () => ({
  ...jest.requireActual('@/utils/gameAnalytics'),
  trackGameComplete: (...args: unknown[]) => mockEvent(...args),
  trackGameStart:(...args:unknown[])=>mockStart(...args),
}))
jest.mock('@/components/ui/BottomSheet', () => ({ visible, children, footer }: {
  visible: boolean; children: React.ReactNode; footer: React.ReactNode
}) => visible ? require('react').createElement('div', null, children, footer) : null)

jest.mock('@/components/games/gameActivityApi', () => ({ reportGameActivityEvent: (...args: unknown[]) => mockReport(...args) }))
jest.mock('@/components/games/useGameProgressOwner', () => ({ useGameProgressOwner: () => mockOwner }))
jest.mock('@/components/ui/LinkPressable', () => ({ href, children }: { href: string; children: React.ReactNode }) =>
  require('react').createElement('a', { href }, children))
jest.mock('@/components/ui/ImageCardMedia', () => () => null)
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string, params?: Record<string, unknown>) => require('@/i18n').translate(key, params) }),
}))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/utils/viewFocus', () => jest.requireActual('@/utils/viewFocus.web'))
  jest.doMock('@/utils/games/gameBackgroundPause', () => jest.requireActual('@/utils/games/gameBackgroundPause.web'))
  jest.doMock('@/components/games/gameInteractiveModules.web', () => ({ GameColoringCanvas: () => require('react').createElement('div', {'data-testid':'synthetic-coloring-canvas'}) }))
  ;({ createElement } = require('react'))
  dom = require('@testing-library/react/pure')
  MiniGamePage = require('@/components/games/MiniGamePage').default
  const progress=require('@/stores/gameProgressStore').useGameProgressStore
  const consume=progress.getState().consumeMiniGameRound
  progress.setState({consumeMiniGameRound:(...args:unknown[])=>{
    const consumed=consume(...args)
    if(consumed)mockComplete(...args)
    return consumed
  }})
  require('@/stores/authStore').useAuthStore.setState({authReady:true,isAuthenticated:false,userId:null})
  HTMLElement.prototype.scrollIntoView = () => undefined
})

afterEach(() => {
  dom.cleanup()
  jest.useRealTimers()
  mockEvent.mockClear()
  mockStart.mockClear()
  mockConfirm.mockReset()
  mockReport.mockClear()
  mockComplete.mockClear()
  mockOwner = 'guest'
  require('@/stores/gameProgressStore').useGameProgressStore.setState({ byOwner: {} })
})

const question = { travelId: 1, statement: 'A', isTrue: false, explain: 'B' }
const game = { kind: 'truefalse', items: [question, { ...question, isTrue: true, statement: 'C' }] }

function start(content: { kind: string; pairs?: unknown[] } = game,sourceSlug?:string) {
  const activity = parseGameActivityDetail({
    kind: 'mini-game', engine: content.kind, slug: 'mini-test', title: 'Test', edition: 1,
    bindings: [{ target_type: 'travel', target_id: '1', travel_slug:sourceSlug, label:sourceSlug?'Article A':undefined }], payload: { schemaVersion: 1, game: content },
  })!
  dom.render(createElement(MiniGamePage, { activity, source: 'catalog', nextStep: null }))
  return (key: string) => dom.fireEvent.click(dom.screen.getByTestId(key))
}

it('keeps the timer optional and permits completion after five minutes, with fresh scores on replay', () => {
  jest.useFakeTimers()
  const click = start()
  click('mini-timer')
  click('mini-play')
  expect(dom.screen.getByTestId('mini-countdown').textContent).toBe('5:00')
  dom.act(() => { jest.advanceTimersByTime(300000) })
  expect(dom.screen.getByTestId('mini-countdown').textContent).toContain('Пять минут')
  click('mini-truefalse-true')
  click('mini-truefalse-next')
  click('mini-truefalse-true')
  click('mini-truefalse-next')
  click('mini-results')
  expect(dom.screen.getByTestId('game-finale').textContent).toContain('1 из 2')
  expect(mockReport).toHaveBeenCalledTimes(1)
  expect(mockComplete).toHaveBeenCalledTimes(1)
  dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Сыграть ещё раз' }))
  expect(dom.screen.getByTestId('mini-countdown').textContent).toBe('5:00')
  expect(dom.screen.getByTestId('mini-truefalse-card-0')).toBeTruthy()
  click('mini-truefalse-false')
  click('mini-truefalse-next')
  click('mini-truefalse-true')
  click('mini-truefalse-next')
  click('mini-results')
  expect(mockEvent.mock.calls.map(([, result]) => result.replay)).toEqual([false, true])
})

it('requires both stakes and host settlement before moving on, including the last question', () => {
  const click = start()
  click('mini-teams')
  dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Понятно' }))
  expect(dom.screen.queryByTestId('mini-countdown')).toBeNull()
  for (const index of [0, 1]) {
    click('mini-bet-1-2')
    click('mini-show-answer')
    expect(dom.screen.queryByTestId('mini-truefalse-verdict')).toBeNull()
    click('mini-bet-2-3')
    click('mini-show-answer')
    click('mini-truefalse-next')
    expect(dom.screen.getByTestId(`mini-truefalse-card-${index}`)).toBeTruthy()
    click('mini-right-1')
    click('mini-settle')
    click('mini-truefalse-next')
  }
  click('mini-results')
  expect(dom.screen.getByTestId('game-score-row-0').textContent).toContain('Очки: 4')
  expect(dom.screen.getByTestId('game-score-row-1').textContent).toContain('Очки: -6')
  dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Сыграть ещё раз' }))
  expect(dom.screen.getByTestId('game-driver-notice')).toBeTruthy()
  expect(dom.screen.queryByTestId('mini-bet-1-2')).toBeNull()
  dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Понятно' }))
  expect(dom.screen.getByTestId('mini-bet-1-2')).toBeTruthy()
})

it('alternates team bets for matched pairs and retains the board until the final pair', () => {
  const pairs = ['a', 'b'].map(label => ({ travelId: 1, image: `/travel-games-media/demo/${label}.webp`, label }))
  const click = start({ kind: 'memory', pairs } as const)
  click('mini-teams')
  dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Понятно' }))
  click('mini-bet-1-1')
  click('mini-memory-card-0')
  click('mini-memory-card-1')
  expect(dom.screen.queryByTestId('mini-results')).toBeNull()
  click('mini-bet-2-3')
  click('mini-memory-card-2')
  click('mini-memory-card-3')
  click('mini-results')
  expect(dom.screen.getByTestId('game-score-row-0').textContent).toContain('Очки: 1')
  expect(dom.screen.getByTestId('game-score-row-1').textContent).toContain('Очки: 3')
})

it('shows both missed cards before handing the phone to the next player', () => {
  jest.useFakeTimers()
  const pairs = ['a', 'b'].map(label => ({ travelId: 1, image: `/travel-games-media/demo/${label}.webp`, label }))
  const click = start({ kind: 'memory', pairs })
  const press = (name: string) => dom.fireEvent.click(dom.screen.getByRole('button', { name }))
  press('Как играем')
  dom.fireEvent.click(dom.screen.getByText('Передаём телефон по очереди'))
  press('Начать')
  press('Я готов')
  click('mini-memory-card-0')
  click('mini-memory-card-3')
  expect(dom.screen.queryByTestId('game-pass-phone')).toBeNull()
  expect(dom.screen.queryByTestId('mini-memory-cover-3')).toBeNull()
  dom.act(() => { jest.advanceTimersByTime(900) })
  expect(dom.screen.getByTestId('game-pass-phone').textContent).toContain('Игроку 2')
  press('Я готов')
  expect(dom.screen.getByTestId('mini-memory-cover-3')).toBeTruthy()
})

it('keeps the active round when the mode is unchanged or a restart is declined', async () => {
  const click = start()
  const apply = async (change: boolean) => {
    click('game-round-menu')
    dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Как играем' }))
    if (change) dom.fireEvent.click(dom.screen.getByText('Передаём телефон по очереди'))
    await dom.act(async () => { dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Начать' })) })
  }
  click('mini-play')
  click('mini-truefalse-false')
  click('mini-truefalse-next')
  await apply(false)
  expect(mockConfirm).not.toHaveBeenCalled()
  expect(dom.screen.getByTestId('mini-truefalse-card-1')).toBeTruthy()
  mockConfirm.mockResolvedValueOnce(false)
  await apply(true)
  expect(mockConfirm).toHaveBeenCalledTimes(1)
  expect(dom.screen.getByTestId('mini-truefalse-card-1')).toBeTruthy()
  mockConfirm.mockResolvedValueOnce(true)
  await apply(true)
  expect(dom.screen.getByTestId('game-pass-phone').textContent).toContain('Игроку 1')
})

it('restores true/false feedback and next question after remount; isolates another owner (#4771)', () => {
  const click = start()
  click('mini-play')
  click('mini-truefalse-false')
  dom.cleanup()
  start()
  expect(dom.screen.getByTestId('mini-truefalse-verdict')).toBeTruthy()
  click('mini-truefalse-next')
  dom.cleanup()
  start()
  expect(dom.screen.getByTestId('mini-truefalse-card-1')).toBeTruthy()
  dom.cleanup()
  mockOwner = 'u22'
  start()
  expect(dom.screen.getByTestId('mini-play')).toBeTruthy()
})

it('restores matched memory cards, one open card, and moves without a new turn (#4771)', () => {
  const pairs = ['a', 'b', 'c'].map(label => ({ travelId: 1, image: '/travel-games-media/demo/'+label+'.webp', label }))
  const content = {kind:'memory',pairs}
  const click = start(content)
  click('mini-play')
  click('mini-memory-card-0')
  click('mini-memory-card-1')
  click('mini-memory-card-2')
  dom.cleanup()
  start(content)
  expect(dom.screen.queryByTestId('mini-memory-cover-0')).toBeNull()
  expect(dom.screen.queryByTestId('mini-memory-cover-1')).toBeNull()
  expect(dom.screen.queryByTestId('mini-memory-cover-2')).toBeNull()
  expect(dom.screen.getByTestId('mini-memory-cover-3')).toBeTruthy()
  click('mini-memory-card-3')
  expect(dom.screen.queryByTestId('mini-memory-cover-3')).toBeNull()
})

it('numbers memory cards by board position and does not reveal the photo answer before matching (#4772)', () => {
  const pairs=[{travelId:1,image:'/travel-games-media/quiz-photos-02-f32f1d5f2e58/nesvizh-bastions.webp',label:'ANSWER-ONE'},
    {travelId:1,image:'/travel-games-media/quiz-photos-02-f32f1d5f2e58/pl-mountains.webp',label:'ANSWER-TWO'}]
  const click=start({kind:'memory',pairs})
  click('mini-play')
  const labels=[0,1,2,3].map(card=>dom.screen.getByTestId('mini-memory-card-'+card).getAttribute('aria-label'))
  expect(new Set(labels).size).toBe(4)
  expect(labels.join(' ')).not.toContain('ANSWER')
  click('mini-memory-card-0')
  expect(dom.screen.getByTestId('mini-memory-card-0').getAttribute('aria-label')).toContain('Кирпичная стена')
  expect(dom.screen.getByTestId('mini-memory-card-0').getAttribute('aria-label')).not.toContain('ANSWER-ONE')
  click('mini-memory-card-1')
  expect(dom.screen.getByTestId('mini-memory-card-0').getAttribute('aria-label')).toContain('ANSWER-ONE')
})

it('offers a picture-only child memory mode with no timer/bets and retains normal mode (#4773)', () => {
  const pairs=['a','b'].map(label=>({travelId:1,image:'/travel-games-media/demo/'+label+'.webp',label}))
  const click=start({kind:'memory',pairs})
  click('mini-timer')
  click('mini-kids')
  expect(dom.screen.queryByTestId('mini-countdown')).toBeNull()
  expect(dom.screen.queryByTestId('mini-bet-1-2')).toBeNull()
  click('mini-memory-card-0')
  click('mini-memory-card-1')
  expect(dom.screen.queryByText('a')).toBeNull()
  click('mini-memory-card-2')
  click('mini-memory-card-3')
  click('mini-results')
  expect(dom.screen.queryByTestId('game-score-row-0')).toBeNull()
})

it('pauses the optional countdown, retains the paused time through remount, and resumes only explicitly (#4774)', () => {
  jest.useFakeTimers()
  const click=start()
  click('mini-timer')
  click('mini-play')
  dom.act(()=>jest.advanceTimersByTime(6000))
  expect(dom.screen.getByTestId('mini-countdown').textContent).toBe('4:54')
  click('mini-timer-toggle')
  dom.act(()=>jest.advanceTimersByTime(5000))
  expect(dom.screen.getByTestId('mini-countdown').textContent).toBe('4:54')
  dom.cleanup()
  start()
  expect(dom.screen.getByTestId('mini-countdown').textContent).toBe('4:54')
  click('mini-timer-toggle')
  dom.act(()=>jest.advanceTimersByTime(1000))
  expect(dom.screen.getByTestId('mini-countdown').textContent).toBe('4:53')
})

it('explains that family/adult team scoring is points only, before and during play (#4775)', () => {
  const click=start()
  expect(dom.screen.getByTestId('mini-team-rules').textContent).toContain('Без денег')
  expect(dom.screen.getByTestId('mini-teams').textContent).toContain('только очки')
  click('mini-teams')
  dom.fireEvent.click(dom.screen.getByRole('button',{name:'Понятно'}))
  expect(dom.screen.getByText('Две команды выбирают 1–3 очка перед ответом: верный +очки, неверный −очки. Без денег и призов.')).toBeTruthy()
})

it('accepts exact keyboard guesses, blocks invalid values and synchronizes the step controls (#4776)',()=>{
  const questions=[{travelId:1,question:'How many?',min:0,max:100,step:5,answer:65,unit:'m'}]
  // Fixture's activity parser receives the exact numeric question payload.
  const click=start({kind:'estimate',questions} as unknown as {kind:string})
  click('mini-play')
  const input=dom.screen.getByTestId('mini-estimate-input')
  dom.fireEvent.change(input,{target:{value:'62'}})
  click('mini-estimate-submit')
  expect(dom.screen.queryByTestId('mini-estimate-verdict')).toBeNull()
  dom.fireEvent.change(input,{target:{value:'60'}})
  expect(dom.screen.getByTestId('mini-estimate-value').textContent).toContain('60')
  click('mini-estimate-plus')
  expect((input as HTMLInputElement).value).toBe('65')
  click('mini-estimate-submit')
  expect(dom.screen.getByTestId('mini-estimate-verdict')).toBeTruthy()
})

it.each([['0',1],['65',3]])('displays the actual estimate score for %s without relying on star colors (#4777)',(value,stars)=>{
  const questions=[{travelId:1,question:'How many?',min:0,max:100,step:5,answer:65,unit:'m'}]
  const click=start({kind:'estimate',questions} as unknown as {kind:string})
  click('mini-play')
  dom.fireEvent.change(dom.screen.getByTestId('mini-estimate-input'),{target:{value}})
  click('mini-estimate-submit')
  expect(dom.screen.getByTestId('mini-estimate-stars').textContent).toContain(stars+' из 3')
})

it.each([['65','Точно!',0],['75','выше',10],['40','ниже',25]])('shows direction and nonnegative absolute error for estimate %s (#4778)',(guess,direction,error)=>{
  const questions=[{travelId:1,question:'How many?',min:0,max:100,step:5,answer:65,unit:'m'}]
  const click=start({kind:'estimate',questions} as unknown as {kind:string})
  click('mini-play')
  dom.fireEvent.change(dom.screen.getByTestId('mini-estimate-input'),{target:{value:guess}})
  expect(dom.screen.queryByTestId('mini-estimate-error-distance')).toBeNull()
  click('mini-estimate-submit')
  const message=dom.screen.getByTestId('mini-estimate-error-distance').textContent
  expect(message).toContain(direction)
  expect(message).toContain('Разница: '+error)
})

it('allows changing points before answer reveal and uses the final choices only (#4779)',()=>{
  const click=start()
  click('mini-teams')
  dom.fireEvent.click(dom.screen.getByRole('button',{name:'Понятно'}))
  click('mini-bet-1-2')
  click('mini-bet-1-1')
  click('mini-bet-2-3')
  click('mini-show-answer')
  expect(dom.screen.queryByTestId('mini-bet-1-1')).toBeNull()
  click('mini-right-1')
  click('mini-settle')
  expect(dom.screen.queryByTestId('mini-bet-1-1')).toBeNull()
  click('mini-truefalse-next')
  click('mini-bet-1-1')
  click('mini-bet-2-1')
  click('mini-show-answer')
  click('mini-right-1')
  click('mini-settle')
  click('mini-truefalse-next')
  click('mini-results')
  expect(dom.screen.getByTestId('game-score-row-0').textContent).toContain('Очки: 2')
  expect(dom.screen.getByTestId('game-score-row-1').textContent).toContain('Очки: -4')
})

it.each([['normal',8,4],['easy',6,2]])('offers reveal %s with independently scoped initial tiles/options (#4780)',(difficulty,hidden,options)=>{
  const content={kind:'reveal',travelId:1,image:'/travel-games-media/demo/one.webp',alt:'Brick wall',options:['A','B','C','D'],answer:1}
  const click=start(content)
  click('mini-difficulty-'+difficulty)
  click('mini-play')
  expect(dom.screen.getAllByTestId(/mini-reveal-tile-/)).toHaveLength(hidden)
  expect(dom.screen.getAllByTestId(/mini-reveal-option-/)).toHaveLength(options)
  dom.cleanup()
  start(content)
  expect(dom.screen.getAllByTestId(/mini-reveal-tile-/)).toHaveLength(hidden)
  expect(dom.screen.getAllByTestId(/mini-reveal-option-/)).toHaveLength(options)
  dom.fireEvent.click(dom.screen.getByRole('button',{name:'B'}))
  click('mini-results')
  expect(dom.screen.getByTestId('game-finale').textContent).toContain(
    difficulty === 'easy' ? 'Лёгкий уровень' : 'Обычный уровень',
  )
})

it('renders public article links only after an answer and does not lose the round (#4781)',()=>{
  const click=start(game,'own-place')
  click('mini-play')
  expect(dom.screen.queryByTestId('mini-source-1')).toBeNull()
  click('mini-truefalse-false')
  expect(dom.screen.getByTestId('mini-source-1').getAttribute('href')).toBe('https://metravel.by/travels/own-place')
  expect(dom.screen.getByTestId('mini-source-1').getAttribute('target')).toBe('_blank')
  click('mini-truefalse-next')
  expect(dom.screen.queryByTestId('mini-source-1')).toBeNull()
})

it('reviews only the finished run with original choices and explanations, and resets on replay (#4782)',()=>{
  const questions=Array.from({length:4},(_,i)=>({travelId:1,statement:'Question '+i,isTrue:i%2===0,explain:'Explanation '+i}))
  const click=start({kind:'truefalse',items:questions} as unknown as {kind:string})
  click('mini-play')
  for(let i=0;i<4;i++){
    expect(dom.screen.queryByTestId('mini-answer-review')).toBeNull()
    click('mini-truefalse-true')
    click('mini-truefalse-next')
  }
  click('mini-results')
  expect(dom.screen.getAllByTestId(/mini-review-row-/)).toHaveLength(4)
  expect(dom.screen.getByTestId('mini-review-row-0').textContent).toContain('Верно')
  expect(dom.screen.getByTestId('mini-review-row-1').textContent).toContain('Неверно')
  expect(dom.screen.getByTestId('mini-review-row-3').textContent).toContain('Explanation 3')
  dom.fireEvent.click(dom.screen.getByRole('button',{name:'Сыграть ещё раз'}))
  expect(dom.screen.queryByTestId('mini-answer-review')).toBeNull()
})

it('reshuffles on explicit replay but reproduces the new layout after remount (#4783)',()=>{
  const pairs=['a','b','c'].map(label=>({travelId:1,image:'/travel-games-media/demo/'+label+'.webp',label}))
  const content={kind:'memory',pairs}
  const click=start(content)
  click('mini-play')
  const layout=()=>dom.screen.getAllByTestId(/mini-memory-card-/).map(node=>node.getAttribute('data-testid'))
  const first=layout()
  for(let i=0;i<6;i++)click('mini-memory-card-'+i)
  click('mini-results')
  dom.fireEvent.click(dom.screen.getByRole('button',{name:'Сыграть ещё раз'}))
  const second=layout()
  expect(second).not.toEqual(first)
  expect([...second].sort()).toEqual([...first].sort())
  dom.cleanup()
  start(content)
  expect(layout()).toEqual(second)
})

it('persists pause synchronously at pagehide before React commits (#4774)',()=>{
  jest.useFakeTimers()
  const click=start()
  click('mini-timer')
  click('mini-play')
  dom.act(()=>jest.advanceTimersByTime(6000))
  const store=require('@/stores/gameProgressStore').useGameProgressStore
  let snapshot:unknown
  const inspect=()=>{snapshot=Object.values(store.getState().byOwner.guest.activities)[0]}
  window.addEventListener('pagehide',inspect,{once:true})
  dom.act(()=>window.dispatchEvent(new Event('pagehide')))
  expect(snapshot).toEqual(expect.objectContaining({round:expect.objectContaining({deadline:null,pausedMs:294000})}))
})

it('consumes a genuine restored terminal exactly once when Results is explicitly opened (#4771)',()=>{
  const click=start()
  click('mini-play')
  click('mini-truefalse-false');click('mini-truefalse-next')
  click('mini-truefalse-true');click('mini-truefalse-next')
  dom.cleanup()
  start()
  click('mini-results')
  expect(dom.screen.getByTestId('game-finale')).toBeTruthy()
  expect(mockReport).toHaveBeenCalledTimes(1)
  expect(mockComplete).toHaveBeenCalledTimes(1)
  dom.cleanup()
  start()
  expect(dom.screen.queryByTestId('mini-results')).toBeNull()
  expect(mockReport).toHaveBeenCalledTimes(1)
})

it('keeps restored replay analytics resumed instead of interpreting remount as another restart (#4771)',()=>{
 const click=start()
 click('mini-play')
 click('mini-truefalse-false');click('mini-truefalse-next')
 click('mini-truefalse-true');click('mini-truefalse-next')
 click('mini-results')
 dom.fireEvent.click(dom.screen.getByRole('button',{name:'Сыграть ещё раз'}))
 click('mini-truefalse-false');click('mini-truefalse-next')
 dom.cleanup()
 mockStart.mockClear()
 start()
 click('mini-truefalse-true');click('mini-truefalse-next')
 expect(mockStart.mock.calls[0]?.[2]).toBe(true)
 click('mini-results')
 expect(mockEvent.mock.calls.at(-1)?.[1]?.replay).toBe(true)
})

it('blocks a rapid third memory tap before the next team has chosen points (#4779)',()=>{
 const pairs=['a','b','c'].map(label=>({travelId:1,image:'/travel-games-media/demo/'+label+'.webp',label}))
 const click=start({kind:'memory',pairs})
 click('mini-teams')
 dom.fireEvent.click(dom.screen.getByRole('button',{name:'Понятно'}))
 click('mini-bet-1-2')
 dom.act(()=>{
  dom.fireEvent.click(dom.screen.getByTestId('mini-memory-card-0'))
  dom.fireEvent.click(dom.screen.getByTestId('mini-memory-card-1'))
  dom.fireEvent.click(dom.screen.getByTestId('mini-memory-card-2'))
 })
 expect(dom.screen.getByTestId('mini-memory-cover-2')).toBeTruthy()
 expect(dom.screen.getByTestId('mini-bet-2-1')).toBeTruthy()
 click('mini-bet-2-1')
 click('mini-memory-card-2')
 expect(dom.screen.queryByTestId('mini-memory-cover-2')).toBeNull()
})

it('remounts the actual round on a replacement of the same authenticated owner, retaining saved progress (#4771)', () => {
  const auth = require('@/stores/authStore').useAuthStore
  const original = auth.getState()
  mockOwner = 'u22'
  try {
    auth.setState({authReady:true,isAuthenticated:true,userId:'22'})
    const click = start()
    click('mini-play');click('mini-truefalse-false')
    expect(dom.screen.getByTestId('mini-truefalse-verdict')).toBeTruthy()
    dom.act(() => auth.getState().applyConfirmedAccountSession({userId:'22',userName:'Synthetic'}))
    expect(dom.screen.getByTestId('mini-truefalse-verdict')).toBeTruthy()
    click('mini-truefalse-next');click('mini-truefalse-true');click('mini-truefalse-next')
    click('mini-results')
    expect(dom.screen.getByTestId('game-finale')).toBeTruthy()
    expect(mockComplete).toHaveBeenCalledTimes(1)
  } finally { dom.cleanup();auth.setState(original) }
})

it('remounts the coloring tool on same-owner replacement; persisted drawing can reopen (#4788)', async () => {
  const auth = require('@/stores/authStore').useAuthStore
  const original = auth.getState()
  mockOwner = 'u22'
  const translate = require('@/i18n').translate
  const ColoringTool = require('@/components/games/GameColoringTool.web').default
  const { COLORING_ART_REVISION } = require('@/components/games/coloringRegions')
  const coverUrl = '/travel-games-media/' + COLORING_ART_REVISION + '/lida.webp'
  const progress = require('@/stores/gameProgressStore').useGameProgressStore
  try {
    auth.setState({authReady:true,isAuthenticated:true,userId:'22'})
    progress.getState().saveRound('u22','color-test','1',{kind:'coloring-v1',src:coverUrl,count:3,entries:[[1,[1,2,3]]]})
    dom.render(createElement(ColoringTool,{legacyId:'lida',coverUrl,progressKey:'color-test',edition:'1'}))
    dom.fireEvent.click(dom.screen.getByRole('button',{name:translate('gamesStatic:coloringResume')}))
    await dom.screen.findByTestId('synthetic-coloring-canvas')
    dom.act(() => auth.getState().applyConfirmedAccountSession({userId:'22',userName:'Synthetic'}))
    expect(dom.screen.queryByTestId('synthetic-coloring-canvas')).toBeNull()
    dom.fireEvent.click(dom.screen.getByRole('button',{name:translate('gamesStatic:coloringResume')}))
    await dom.screen.findByTestId('synthetic-coloring-canvas')
  } finally { dom.cleanup();auth.setState(original) }
})
