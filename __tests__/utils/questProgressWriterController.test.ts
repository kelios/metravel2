import { createQuestProgressWriter, initialQuestWriterState, reduceQuestWriter, type QuestWriterEffects } from '@/utils/questProgressWriterController'
import type { QuestProgressScope } from '@/utils/questProgressScope'
import type { ApiQuestProgress } from '@/api/quests'
import { resetQuestProgressRunLeasesForTests } from '@/utils/questProgressResetLease'

const data = { currentIndex: 1, unlockedIndex: 1, answers: { step: 'private' }, attempts: {}, hints: {}, showMap: true }
const row = { id: 21, completed: false, answers: data.answers } as ApiQuestProgress
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }
function fixture() {
    let current = true
    const scope: QuestProgressScope = { owner: '169', key: 'A-lifetime', isCurrent: () => current, assertCurrent: () => { if (!current) throw new Error('retired') } }
    const publish = jest.fn()
    const enqueue = jest.fn(async () => undefined)
    const effects: QuestWriterEffects = {
        read: jest.fn(async () => null), push: jest.fn(async () => row),
        settleDeletions: jest.fn(async () => true), subscribeWrites: jest.fn(() => () => {}),
        dequeue: jest.fn(async () => undefined), dequeueDelivered: jest.fn(async () => undefined),
        dropEnded: jest.fn(async () => undefined), enqueue,
        deliverOrEnqueue: jest.fn(async () => undefined), deleteOrEnqueue: jest.fn(async () => true),
        syncCompletion: jest.fn(), currentWriteEpoch: () => 1, resetGuestClaim: jest.fn(async () => undefined),
        clock: { set: (run,delay)=>setTimeout(run,delay), clear: id=>clearTimeout(id) }, online:()=>true, warn:jest.fn(),
    }
    const writer = createQuestProgressWriter('q', scope, effects, publish)
    return { writer,effects,scope,publish,enqueue,retire:()=>{current=false} }
}
beforeEach(()=>{ jest.useFakeTimers(); resetQuestProgressRunLeasesForTests() })
afterEach(()=>{ jest.clearAllTimers(); jest.useRealTimers() })

it('state reducer is immutable and acknowledges only the exact pending snapshot',()=>{
    const original=initialQuestWriterState(), first=reduceQuestWriter(original,{type:'save',pending:data})
    const newer={...data, answers:{step:'new'}}
    const second=reduceQuestWriter(first,{type:'save',pending:newer})
    const acknowledged=reduceQuestWriter(second,{type:'writeAcknowledged',row,sent:data})
    expect(original.pending).toBeNull(); expect(first.pending).toBe(data); expect(acknowledged.pending).toBe(newer)
    expect(acknowledged.rowId).toBe(21)
})

it('an old route callback after disposal cannot save to its own or the next route',async()=>{
    const {writer,effects}=fixture(); writer.start(); await flush(); writer.saveProgress(data); writer.stop()
    writer.saveProgress({...data,answers:{step:'late'}}); jest.advanceTimersByTime(60000); await flush()
    expect(effects.push).not.toHaveBeenCalled(); expect(effects.deliverOrEnqueue).toHaveBeenCalledTimes(1)
    expect((effects.deliverOrEnqueue as jest.Mock).mock.calls[0][1].answers).toEqual(data.answers)
})

it('on retired session, stop persists only the captured owner and no stale callback dispatches',async()=>{
    const {writer,effects,retire,enqueue}=fixture(); writer.start(); await flush(); writer.saveProgress(data); retire(); writer.stop()
    writer.saveProgress({...data,answers:{step:'late'}}); jest.advanceTimersByTime(10000); await flush()
    expect(effects.push).not.toHaveBeenCalled(); expect(effects.deliverOrEnqueue).not.toHaveBeenCalled()
    expect(enqueue).toHaveBeenCalledTimes(1); expect(enqueue).toHaveBeenCalledWith('q',data,'169',expect.any(Object))
})

it('stale late acknowledgement does not republish a retired owner or drop newer queue data',async()=>{
    const {writer,effects,retire,publish}=fixture(); writer.start(); await flush()
    let acknowledge!: (value: ApiQuestProgress)=>void
    ;(effects.push as jest.Mock).mockImplementationOnce(()=>new Promise(resolve=>{acknowledge=resolve}))
    writer.saveProgress(data); jest.advanceTimersByTime(2000); await flush()
    const before=publish.mock.calls.length; retire(); acknowledge(row); await flush(); writer.stop()
    expect(publish.mock.calls.length).toBe(before); expect(effects.dequeueDelivered).not.toHaveBeenCalled()
})

it('rejects a write event without exact matching owner before projection', async () => {
    const {writer,effects,publish}=fixture(); writer.start(); await flush()
    const listener=(effects.subscribeWrites as jest.Mock).mock.calls[0][0]
    const before=publish.mock.calls.length
    listener('q',row,1,undefined)
    listener('q',row,1,'170')
    expect(publish.mock.calls.length).toBe(before)
    listener('q',row,2,'169')
    expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({progress:row}))
    writer.stop()
})
