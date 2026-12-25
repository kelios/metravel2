import { act, renderHook, waitFor } from '@testing-library/react-native'

jest.mock('@/api/userPoints', () => ({
  userPointsApi: { getPointsByIds: jest.fn() },
}))
jest.mock('@/utils/logger', () => ({ logError: jest.fn(), logWarn: jest.fn(), logInfo: jest.fn() }))

const { userPointsApi } = require('@/api/userPoints')
const mockGetByIds = userPointsApi.getPointsByIds as jest.Mock

import { userPointDetailsStore, useUserPointDetail } from '@/components/UserPoints/userPointDetailsStore'
import type { ImportedPoint, UserPointPin } from '@/types/userPoints'

const pin = (id: number, extra: Partial<UserPointPin> = {}): UserPointPin =>
  ({ id, latitude: 50 + id, longitude: 20 + id, color: 'blue', status: 'planning', category: 'other', ...extra }) as UserPointPin
const full = (id: number, extra: Partial<ImportedPoint> = {}): ImportedPoint =>
  ({ ...pin(id), name: `Point ${id}`, address: `Addr ${id}`, ...extra }) as unknown as ImportedPoint

const flush = () => new Promise((r) => setTimeout(r, 60))

describe('userPointDetailsStore (#3161)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    userPointDetailsStore.setOwner('1')
    userPointDetailsStore.clear()
    mockGetByIds.mockImplementation(async (ids: number[]) => ids.map((id) => full(id)))
  })

  it('склеивает ensure одного кадра в один запрос ids и отдаёт карточки', async () => {
    const a = await renderHook(() => useUserPointDetail(pin(1)))
    const b = await renderHook(() => useUserPointDetail(pin(2)))
    expect(a.result.current.hydrating).toBe(true)

    await waitFor(() => expect(a.result.current.hydrating).toBe(false))
    await waitFor(() => expect(b.result.current.hydrating).toBe(false))
    expect(mockGetByIds).toHaveBeenCalledTimes(1)
    expect(mockGetByIds.mock.calls[0][0].sort()).toEqual([1, 2])
    expect(a.result.current.point.name).toBe('Point 1')
  })

  it('полная запись (есть name) проходит без запроса', async () => {
    const { result } = await renderHook(() => useUserPointDetail(full(5)))
    expect(result.current.hydrating).toBe(false)
    await flush()
    expect(mockGetByIds).not.toHaveBeenCalled()
  })

  it('поля пина новее карточки: цвет/статус/координаты берутся из пина', async () => {
    userPointDetailsStore.upsert(full(3, { color: 'red', status: 'planning' }))
    const { result } = await renderHook(() => useUserPointDetail(pin(3, { color: 'green', status: 'visited' })))
    expect(result.current.hydrating).toBe(false)
    expect(result.current.point.color).toBe('green')
    expect(result.current.point.status).toBe('visited')
    expect(result.current.point.name).toBe('Point 3')
    expect(mockGetByIds).not.toHaveBeenCalled()
  })

  it('patch/remove/clear меняют карточки без перезапроса, failed помечает упавший запрос', async () => {
    userPointDetailsStore.upsert(full(7))
    userPointDetailsStore.patch([7, 8], { color: 'black' })
    expect(userPointDetailsStore.get(7)?.color).toBe('black')
    userPointDetailsStore.remove([7])
    expect(userPointDetailsStore.get(7)).toBeUndefined()

    mockGetByIds.mockRejectedValueOnce(new Error('network'))
    const { result } = await renderHook(() => useUserPointDetail(pin(9)))
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.hydrating).toBe(true)

    // Повторный ensure после обрыва снова идёт на сервер.
    await act(async () => {
      userPointDetailsStore.ensure([9])
      await flush()
    })
    await waitFor(() => expect(result.current.hydrating).toBe(false))
    expect(mockGetByIds).toHaveBeenCalledTimes(2)

    userPointDetailsStore.clear()
    expect(userPointDetailsStore.get(9)).toBeUndefined()
  })

  it('does not resurrect a confirmed removal from a stale in-flight detail response', async () => {
    let release!: () => void;
    mockGetByIds.mockImplementationOnce((ids: number[]) => new Promise(resolve => {
      release = () => resolve(ids.map(id => full(id)));
    }));
    userPointDetailsStore.ensure([3001,3002]);
    await flush();
    expect(mockGetByIds).toHaveBeenCalledWith([3001,3002]);
    userPointDetailsStore.removeConfirmed('1', [3001]);
    release();
    await flush();
    expect(userPointDetailsStore.get(3001)).toBeUndefined();
    expect(userPointDetailsStore.isGone(3001)).toBe(true);
    expect(userPointDetailsStore.get(3002)?.id).toBe(3002);
    userPointDetailsStore.clear();
    userPointDetailsStore.ensure([3001]);
    await flush();
    expect(mockGetByIds).toHaveBeenCalledTimes(1);
    userPointDetailsStore.setOwner('2');
    userPointDetailsStore.ensure([3001]);
    await flush();
    expect(userPointDetailsStore.get(3001)?.id).toBe(3001);
  });

  it('merges confirmed edit fields over an older in-flight detail GET without fabricating an unloaded record', async () => {
    let release!: () => void;
    mockGetByIds.mockImplementationOnce((ids:number[]) => new Promise(resolve => {
      release = () => resolve(ids.map(id => full(id)));
    }));
    userPointDetailsStore.ensure([4001,4002]);
    await flush();
    userPointDetailsStore.patch([4001], {color:'red',id:999}, '1');
    expect(userPointDetailsStore.get(4001)).toBeUndefined();
    expect(userPointDetailsStore.get(999)).toBeUndefined();
    userPointDetailsStore.patch([4001], {status: 'visited' as ImportedPoint['status']}, '1');
    userPointDetailsStore.patch([4002], {color:'green'}, '2');
    release();
    await flush();
    expect(userPointDetailsStore.get(4001)).toMatchObject({id:4001,color:'red',status:'visited',name:'Point 4001'});
    expect(userPointDetailsStore.get(4002)).toMatchObject({id:4002,color:'blue'});
    expect(userPointDetailsStore.get(999)).toBeUndefined();
  });

  it('does not apply an old owner edit to the next owner or resurrect a confirmed deletion', async () => {
    let release!: () => void;
    mockGetByIds.mockImplementationOnce((ids:number[]) => new Promise(resolve => {
      release = () => resolve(ids.map(id => full(id)));
    }));
    userPointDetailsStore.ensure([4003,4004]);
    await flush();
    userPointDetailsStore.patch([4003,4004], {color:'red'}, '1');
    userPointDetailsStore.removeConfirmed('1',[4004]);
    userPointDetailsStore.patch([4004], {color:'green'}, '1');
    release();
    await flush();
    expect(userPointDetailsStore.get(4003)?.color).toBe('red');
    expect(userPointDetailsStore.get(4004)).toBeUndefined();
    userPointDetailsStore.setOwner('2');
    userPointDetailsStore.ensure([4003,4004]);
    await flush();
    expect(userPointDetailsStore.get(4003)?.color).toBe('blue');
    expect(userPointDetailsStore.get(4004)?.color).toBe('blue');
  });

  it('drops the old generation overlay and ignores old GET when a new owner reads the same ID', async () => {
    let oldRelease!:()=>void;
    let newRelease!:()=>void;
    mockGetByIds.mockImplementationOnce((ids:number[])=>new Promise(resolve=>{oldRelease=()=>resolve(ids.map(id=>full(id,{name:'Old owner'})));}));
    mockGetByIds.mockImplementationOnce((ids:number[])=>new Promise(resolve=>{newRelease=()=>resolve(ids.map(id=>full(id,{name:'New owner'})));}));
    userPointDetailsStore.ensure([4006]);
    await flush();
    userPointDetailsStore.patch([4006],{color:'red'},'1');
    userPointDetailsStore.setOwner('2');
    userPointDetailsStore.ensure([4006]);
    await flush();
    oldRelease();
    await flush();
    expect(userPointDetailsStore.get(4006)).toBeUndefined();
    newRelease();
    await flush();
    expect(userPointDetailsStore.get(4006)).toMatchObject({name:'New owner',color:'blue'});
  });

  it('confirmed PATCH clears an older settled missing marker and requests real details without inventing fields', async () => {
    mockGetByIds.mockResolvedValueOnce([]);
    userPointDetailsStore.ensure([4010]);
    await flush();
    expect(userPointDetailsStore.isGone(4010)).toBe(true);
    mockGetByIds.mockResolvedValueOnce([full(4010,{color:'red'})]);
    userPointDetailsStore.patch([4010], {color:'red'}, '1');
    expect(userPointDetailsStore.isGone(4010)).toBe(false);
    expect(userPointDetailsStore.get(4010)).toBeUndefined();
    await flush();
    expect(mockGetByIds).toHaveBeenCalledTimes(2);
    expect(userPointDetailsStore.get(4010)).toMatchObject({id:4010,color:'red'});
  });

  it('older multi-chunk finalizer cannot unlock a retried missing ID that is still in flight', async () => {
    let finishFirst!:()=>void;
    let finishTail!:()=>void;
    let finishRetry!:()=>void;
    const target = 4100;
    const ids = Array.from({length:61},(_,i)=>target+i);
    mockGetByIds.mockImplementationOnce((chunk:number[])=>new Promise(resolve=>{
      finishFirst=()=>resolve(chunk.filter(id=>id!==target).map(id=>full(id)));
    }));
    mockGetByIds.mockImplementationOnce((chunk:number[])=>new Promise(resolve=>{
      finishTail=()=>resolve(chunk.map(id=>full(id)));
    }));
    mockGetByIds.mockImplementationOnce(()=>new Promise(resolve=>{
      finishRetry=()=>resolve([full(target,{color:'red'})]);
    }));
    userPointDetailsStore.ensure(ids);
    await flush();
    userPointDetailsStore.patch([target],{color:'red'},'1');
    finishFirst();
    await flush();
    expect(mockGetByIds).toHaveBeenCalledTimes(3);
    finishTail();
    await flush();
    userPointDetailsStore.ensure([target]);
    await flush();
    expect(mockGetByIds).toHaveBeenCalledTimes(3);
    finishRetry();
    await flush();
    expect(userPointDetailsStore.get(target)).toMatchObject({id:target,color:'red'});
  });

  it('re-reads a stale absent result following a confirmed edit, with no fabricated or gone card', async () => {
    let release!:()=>void;
    mockGetByIds.mockImplementationOnce(()=>new Promise(resolve=>{release=()=>resolve([]);}));
    mockGetByIds.mockImplementationOnce(async(ids:number[])=>ids.map(id=>full(id,{color:'red'})));
    userPointDetailsStore.ensure([4005]);
    await flush();
    userPointDetailsStore.patch([4005], {color:'red'}, '1');
    expect(userPointDetailsStore.get(4005)).toBeUndefined();
    release();
    await flush();
    expect(userPointDetailsStore.isGone(4005)).toBe(false);
    expect(mockGetByIds).toHaveBeenCalledTimes(2);
    expect(userPointDetailsStore.get(4005)).toMatchObject({id:4005,color:'red',name:'Point 4005'});
  });

  it('после clear() смонтированная карточка заказывает запись заново, а не остаётся каркасом', async () => {
    const { result } = await renderHook(() => useUserPointDetail(pin(21)))
    await waitFor(() => expect(result.current.hydrating).toBe(false))
    expect(mockGetByIds).toHaveBeenCalledTimes(1)

    await act(async () => {
      userPointDetailsStore.clear()
    })
    await waitFor(() => expect(mockGetByIds).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(result.current.hydrating).toBe(false))
  })

  it('упавший запрос store повторяет сам, без нового ensure', async () => {
    jest.useFakeTimers()
    try {
      mockGetByIds.mockRejectedValueOnce(new Error('network'))
      const { result } = await renderHook(() => useUserPointDetail(pin(31)))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(60)
      })
      expect(result.current.failed).toBe(true)
      await act(async () => {
        await jest.advanceTimersByTimeAsync(2100)
      })
      expect(mockGetByIds).toHaveBeenCalledTimes(2)
      expect(result.current.hydrating).toBe(false)
      expect(result.current.failed).toBe(false)
    } finally {
      jest.useRealTimers()
    }
  })

  it('пока летит первый чанк, ensure id второго чанка не дублирует запрос', async () => {
    const releases: Array<() => void> = []
    mockGetByIds.mockImplementation(
      (ids: number[]) => new Promise((resolve) => releases.push(() => resolve(ids.map((id) => full(id))))),
    )
    const ids = Array.from({ length: 70 }, (_, i) => 100 + i)
    userPointDetailsStore.ensure(ids)
    await flush()
    expect(mockGetByIds).toHaveBeenCalledTimes(1)
    userPointDetailsStore.ensure([169])
    await flush()
    expect(mockGetByIds).toHaveBeenCalledTimes(1)
    await act(async () => {
      releases.shift()?.()
      await flush()
    })
    expect(mockGetByIds).toHaveBeenCalledTimes(2)
    expect(mockGetByIds.mock.calls[1][0]).toContain(169)
    await act(async () => {
      releases.shift()?.()
      await flush()
    })
    expect(userPointDetailsStore.get(169)?.name).toBe('Point 169')
  })

  it('id, которого сервер не вернул, помечается gone: пин без каркаса, onMissing уведомляет один раз', async () => {
    mockGetByIds.mockImplementation(async (ids: number[]) => ids.filter((id) => id !== 21).map((id) => full(id)))
    const missing: number[][] = []
    const off = userPointDetailsStore.onMissing((ids) => missing.push(ids))
    const okCard = await renderHook(() => useUserPointDetail(pin(20)))
    const goneCard = await renderHook(() => useUserPointDetail(pin(21)))
    await waitFor(() => expect(okCard.result.current.hydrating).toBe(false))
    await waitFor(() => expect(goneCard.result.current.hydrating).toBe(false))
    expect(goneCard.result.current.failed).toBe(false)
    expect((goneCard.result.current.point as any).name).toBeUndefined()
    expect(missing).toEqual([[21]])
    expect(userPointDetailsStore.isGone(21)).toBe(true)
    // Повторный ensure исчезнувшей точки в сеть не ходит.
    userPointDetailsStore.ensure([21])
    await flush()
    expect(mockGetByIds).toHaveBeenCalledTimes(1)
    off()
  })

  it('пин с name (#3185) всё равно гидратируется: признак полной записи — поля карточки, не name', async () => {
    const { result } = await renderHook(() => useUserPointDetail(pin(30, { name: 'Озеро' })))
    expect(result.current.hydrating).toBe(true)
    await waitFor(() => expect(result.current.hydrating).toBe(false))
    expect(result.current.point.address).toBe('Addr 30')
  })

  it.each(['resolve','reject'] as const)('old ABA %s and finally cannot alter or unlock current-generation requests', async outcome => {
    let finishOld!: () => void;
    let finishNew!: () => void;
    mockGetByIds.mockImplementationOnce(() => new Promise((resolve,reject) => {
      finishOld = () => outcome === 'resolve' ? resolve([full(3011,{name:'old'})]) : reject(new Error('old network'));
    })).mockImplementationOnce(() => new Promise(resolve => {
      finishNew = () => resolve([full(3011,{name:'new'}),full(3012,{name:'new other'})]);
    }));
    userPointDetailsStore.ensure([3011,3012]);
    await flush();
    userPointDetailsStore.setOwner('2');
    userPointDetailsStore.setOwner('1');
    userPointDetailsStore.ensure([3011,3012]);
    await flush();
    expect(mockGetByIds).toHaveBeenCalledTimes(2);
    finishOld();
    await flush();
    expect(userPointDetailsStore.get(3011)).toBeUndefined();
    expect(userPointDetailsStore.isFailed(3011)).toBe(false);
    expect(userPointDetailsStore.isGone(3012)).toBe(false);
    userPointDetailsStore.ensure([3011,3012]);
    await flush();
    expect(mockGetByIds).toHaveBeenCalledTimes(2);
    finishNew();
    await flush();
    expect(userPointDetailsStore.get(3011)?.name).toBe('new');
    expect(userPointDetailsStore.get(3012)?.name).toBe('new other');
  });

  it('rejects stale same-owner scope response before commit and adopts a fresh scope', async () => {
    let active = true;
    const oldScope = {owner:'1',isCurrent:()=>active,beforeFetch:()=>{if(!active)throw new Error('retired');}};
    let complete!: () => void;
    mockGetByIds.mockImplementationOnce((_ids,guard) => new Promise(resolve => {
      guard();
      complete = () => resolve([full(3013,{name:'old'})]);
    }));
    userPointDetailsStore.setOwner('1',oldScope);
    userPointDetailsStore.ensure([3013]);
    await flush();
    active = false;
    complete();
    await flush();
    expect(userPointDetailsStore.get(3013)).toBeUndefined();
    userPointDetailsStore.ensure([3013]);
    await flush();
    expect(mockGetByIds).toHaveBeenCalledTimes(1);
    userPointDetailsStore.setOwner('1',{owner:'1',isCurrent:()=>true,beforeFetch:()=>{}});
    userPointDetailsStore.ensure([3013]);
    await flush();
    expect(mockGetByIds).toHaveBeenCalledTimes(2);
    expect(userPointDetailsStore.get(3013)?.name).toBe('Point 3013');
  });

  it('clear while hydrating starts a new generation and does not restore a confirmed deletion', async () => {
    let complete!: () => void;
    mockGetByIds.mockImplementationOnce(() => new Promise(resolve => {complete=()=>resolve([full(3014,{name:'old'}), full(3015,{name:'old removed'})]);}));
    userPointDetailsStore.ensure([3014,3015]);
    await flush();
    userPointDetailsStore.removeConfirmed('1',[3015]);
    userPointDetailsStore.clear();
    userPointDetailsStore.ensure([3014,3015]);
    await flush();
    expect(mockGetByIds.mock.calls[1][0]).toEqual([3014]);
    complete();
    await flush();
    expect(userPointDetailsStore.get(3014)?.name).toBe('Point 3014');
    expect(userPointDetailsStore.get(3015)).toBeUndefined();
    expect(userPointDetailsStore.isGone(3015)).toBe(true);
  });

  it('смена владельца стирает карточки и не кладёт ответ прежнего владельца', async () => {
    let release: (() => void) | null = null
    mockGetByIds.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve([full(11)])
        }),
    )
    mockGetByIds.mockImplementationOnce(() => new Promise(() => {})) // new owner read still pending
    const { result } = await renderHook(() => useUserPointDetail(pin(11)))
    await flush()
    act(() => userPointDetailsStore.setOwner('2'))
    release?.()
    await flush()
    expect(userPointDetailsStore.get(11)).toBeUndefined()
    expect(result.current.hydrating).toBe(true)
  })
})
