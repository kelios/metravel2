import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';

import { buildTravelDraftKey, useDraftRecovery } from '@/hooks/useDraftRecovery';
import { applySmartImageLayout } from '@/utils/richTextImageLayout';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn(async (key: string) => {
        store.delete(key);
      }),
      clear: jest.fn(async () => {
        store.clear();
      }),
    },
  };
});

const AsyncStorage = require('@react-native-async-storage/async-storage').default as {
  getItem: jest.Mock;
  setItem: jest.Mock;
  removeItem: jest.Mock;
  clear: jest.Mock;
};

describe('useDraftRecovery', () => {
  const travelId = '443';
  const ownerId = '7';
  const draftKey = `metravel_travel_draft_u${ownerId}_${travelId}`;
  const originalPlatform = Platform.OS;

  const setPlatformOs = (os: string) => {
    Object.defineProperty(Platform, 'OS', {
      value: os,
      configurable: true,
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    setPlatformOs('ios');
    localStorage.clear();
    void AsyncStorage.clear();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  afterAll(() => {
    setPlatformOs(originalPlatform);
  });

  it('shows pending draft when storage has a recent draft different from currentData', async () => {
    await AsyncStorage.setItem(
      draftKey,
      JSON.stringify({ data: { name: 'draft' }, timestamp: Date.now() - 60_000 })
    );

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'server' } as any,
      })
    );

    await waitFor(() => {
      expect(result.current.hasPendingDraft).toBe(true);
    });
  });

  it('binds immutable data at schedule time before a later mutable form edit', async () => {
    const { result } = await renderHook(() => useDraftRecovery({ ownerId, travelId, isNew: false }));
    const mutable = { name: 'scheduled' };
    await act(() => result.current.saveDraft(mutable as any));
    mutable.name = 'mutated without scheduling';
    await act(async () => { expect(await result.current.flushDraft()).toBe(true); });
    expect(JSON.parse(await AsyncStorage.getItem(draftKey)).data.name).toBe('scheduled');
  });

  it('preserves canonical persisted keys and rejects ambiguous owner/suffix delimiters', () => {
    expect(buildTravelDraftKey({ ownerId: '7', travelId: '443', isNew: false })).toBe(draftKey);
    const ownerWithDelimiter = buildTravelDraftKey({ ownerId: '7_new', travelId: '443', isNew: false });
    const newScope = buildTravelDraftKey({ ownerId: '7', travelId: null, isNew: true, newDraftScope: '443' });
    expect(ownerWithDelimiter).toBe('metravel_travel_draft_u7%5Fnew_443');
    expect(newScope).toBe('metravel_travel_draft_u7_new_443');
    expect(ownerWithDelimiter).not.toBe(newScope);
    expect(buildTravelDraftKey({ ownerId: '7', travelId: 'new_443', isNew: false })).toBeNull();
    expect(buildTravelDraftKey({ ownerId: '7', travelId: null, isNew: true, newDraftScope: 'note' })).toBeNull();
  });

  it('retains the unsaved new draft when another owner arrives on an existing article', async () => {
    const screen = await renderHook(({ owner, id, isNew, data }) => useDraftRecovery({
      ownerId: owner, travelId: id, isNew, currentData: data as any,
    }), { initialProps: { owner: '7', id: null as string | null, isNew: true, data: { name: 'new A' } as { id?: number; name: string } } });
    await act(() => screen.result.current.saveDraft({ name: 'unsaved A' } as any));
    await screen.rerender({ owner: '8', id: '444', isNew: false, data: { id: 444, name: 'B server' } });
    await waitFor(async () => expect(await AsyncStorage.getItem('metravel_travel_draft_u7_new')).toContain('unsaved A'));
    expect(await AsyncStorage.getItem('metravel_travel_draft_u8_444')).toBeNull();
    expect(screen.result.current.hasPendingDraft).toBe(false);
  });

  it('auto-removes pending draft when it is identical to currentData (ignores undefined shape diffs)', async () => {
    await AsyncStorage.setItem(
      draftKey,
      JSON.stringify({
        data: { name: 'same', optional: undefined },
        timestamp: Date.now() - 60_000,
      })
    );

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'same' } as any,
      })
    );

    await waitFor(() => {
      expect(result.current.hasPendingDraft).toBe(false);
    });

    const stored = await AsyncStorage.getItem(draftKey);
    expect(stored).toBeNull();
  });

  it('auto-removes stale draft when it only differs by empty form defaults', async () => {
    await AsyncStorage.setItem(
      draftKey,
      JSON.stringify({
        data: {
          id: 443,
          name: 'same',
          month: [],
          description: '__draft_placeholder__',
        },
        timestamp: Date.now() - 60_000,
      })
    );

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: {
          id: '443',
          name: 'same',
          month: [],
          visitedDate: '',
          description: '',
          coordsMeTravel: [],
        } as any,
      })
    );

    await waitFor(() => {
      expect(result.current.hasPendingDraft).toBe(false);
    });

    const stored = await AsyncStorage.getItem(draftKey);
    expect(stored).toBeNull();
  });

  it.each([
    ['SEO', { meta_description: 'changed snippet' }],
    ['caption', { gallery: [{ id: 1, url: '/gallery/a.jpg', caption: 'changed caption' }, { id: 2, url: '/gallery/b.jpg' }] }],
    ['gallery order', { gallery: [{ id: 2, url: '/gallery/b.jpg' }, { id: 1, url: '/gallery/a.jpg', caption: 'first caption' }] }],
    ['point image', { coordsMeTravel: [{ lat: 1, lng: 2, address: 'fixture', categories: [1], country: 3, image: '/address-image/new.jpg' }] }],
    ['point country', { coordsMeTravel: [{ lat: 1, lng: 2, address: 'fixture', categories: [1], country: 4, image: '/address-image/old.jpg' }] }],
    ['point image removal', { coordsMeTravel: [{ lat: 1, lng: 2, address: 'fixture', categories: [1], country: 3, image: null }] }],
  ])('offers recovery for an unsaved %s-only change', async (_label, change) => {
    const server = { name: 'fixture article', meta_description: 'old snippet',
      gallery: [{ id: 1, url: '/gallery/a.jpg', caption: 'first caption' }, { id: 2, url: '/gallery/b.jpg' }],
      coordsMeTravel: [{ lat: 1, lng: 2, address: 'fixture', categories: [1], country: 3, image: '/address-image/old.jpg' }] };
    await AsyncStorage.setItem(draftKey, JSON.stringify({ data: { ...server, ...(change as object) }, timestamp: Date.now() - 60_000 }));
    const { result } = await renderHook(() => useDraftRecovery({ ownerId, travelId, isNew: false, enabled: true, currentData: server as any }));
    await waitFor(() => expect(result.current.hasPendingDraft).toBe(true));
    expect(await AsyncStorage.getItem(draftKey)).not.toBeNull();
  });

  it('does not recover server-equivalent durable image aliases, captions and country IDs', async () => {
    const base = { name: 'fixture article', meta_description: 'snippet', travel_image_thumb_url: '/travel-image/cover.jpg',
      gallery: [{ id: 1, url: '/gallery/a.jpg', caption: 'caption' }],
      coordsMeTravel: [{ lat: 1, lng: 2, address: 'fixture', categories: [1], country: 3, image: '/address-image/a.jpg' },
        { lat: 2, lng: 3, address: 'fixture two', categories: [1], country: null, image: '/travel-image/cover.jpg' }] };
    await AsyncStorage.setItem(draftKey, JSON.stringify({ data: base, timestamp: Date.now() - 60_000 }));
    const server = { ...base, gallery: [{ id: '1', url: 'https://fixture.invalid/gallery/a-thumb.jpg', caption: 'caption' }],
      coordsMeTravel: [{ ...base.coordsMeTravel[0], country: '3', image: 'https://fixture.invalid/address-image/a.jpg' },
        { ...base.coordsMeTravel[1], country: 0, image: null }] };
    const { result } = await renderHook(() => useDraftRecovery({ ownerId, travelId, isNew: false, enabled: true, currentData: server as any }));
    await waitFor(async () => expect(await AsyncStorage.getItem(draftKey)).toBeNull());
    expect(result.current.hasPendingDraft).toBe(false);
  });

  it('auto-removes phantom draft that differs only by server-echo noise (false recovery dialog, #board)', async () => {
    // Реальный сценарий: после успешного сейва rehydrate маркеров перезаписал
    // черновик = те же данные, но в форме upsert-ответа (другие id/image у точек,
    // числовой year, свежий updated_at, абсолютные URL галереи). При следующем
    // открытии GET-нормализация даёт другую структуру — диалог показываться НЕ должен.
    await AsyncStorage.setItem(
      draftKey,
      JSON.stringify({
        data: {
          id: 443,
          slug: 'old-slug',
          updated_at: '2026-07-05T10:00:00Z',
          name: 'Моё путешествие',
          year: 2024,
          publish: true,
          moderation: true,
          countries: [3, 7],
          categories: ['2', '1'],
          coordsMeTravel: [
            {
              id: null,
              lat: '53.900001',
              lng: 27.5667,
              address: 'Минск, пл. Независимости',
              categories: [5],
              image: 'blob:http://localhost/dead-preview',
            },
          ],
          gallery: [{ id: 10, url: 'https://metravel.by/gallery/a-small.jpg' }],
          travel_image_thumb_url: 'https://metravel.by/travel-image/cover.jpg',
        },
        timestamp: Date.now() - 60_000,
      })
    );

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: {
          id: '443',
          slug: 'new-slug',
          updated_at: '2026-07-06T09:00:00Z',
          name: 'Моё путешествие',
          year: '2024',
          publish: true,
          moderation: true,
          countries: ['7', '3'],
          categories: [1, 2],
          coordsMeTravel: [
            {
              id: 9001,
              lat: 53.900001,
              lng: '27.5667',
              address: 'Минск, пл. Независимости',
              categories: ['5'],
              image: '/address-image/9001.jpg',
            },
          ],
          gallery: [{ id: '10', url: '/gallery/a.jpg' }],
          travel_image_thumb_url: '/travel-image/cover.jpg',
        } as any,
      })
    );

    await waitFor(() => {
      expect(result.current.hasPendingDraft).toBe(false);
    });
    expect(await AsyncStorage.getItem(draftKey)).toBeNull();
  });

  it('auto-removes phantom draft where description differs only by smart-image-layout re-pass (travel 672 case)', async () => {
    // Регресс на фантомный черновик travel/672: описание с картинками прогоняется
    // через applySmartImageLayout при каждом сейве. Раньше трансформ был НЕ
    // идемпотентным — каждый прогон добавлял по лишнему пробелу в `<p  class="…">`,
    // так что перезаписанный после сейва черновик отличался от серверного описания
    // одним лишь дрейфом пробелов → ложный диалог «есть несохранённые изменения».
    const serverDescription =
      '<p>Вступление к маршрутам.</p><p class="img-float-right figure-portrait"><img src="https://metravel.by/address-image/1/c.webp"></p><p>Дальше текст.</p>';
    // Черновик = описание, повторно прогнанное через layout (как после сейва).
    const driftedDescription = applySmartImageLayout(
      applySmartImageLayout(serverDescription),
    );

    await AsyncStorage.setItem(
      draftKey,
      JSON.stringify({
        data: {
          id: 672,
          name: 'Маршруты выходного дня',
          publish: true,
          moderation: true,
          description: driftedDescription,
        },
        timestamp: Date.now() - 60_000,
      })
    );

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: {
          id: '443',
          name: 'Маршруты выходного дня',
          publish: true,
          moderation: true,
          description: applySmartImageLayout(serverDescription),
        } as any,
      })
    );

    await waitFor(() => {
      expect(result.current.hasPendingDraft).toBe(false);
    });
    expect(await AsyncStorage.getItem(draftKey)).toBeNull();
  });

  it('still shows the dialog when the draft has a real user edit (text changed)', async () => {
    await AsyncStorage.setItem(
      draftKey,
      JSON.stringify({
        data: { id: '443', name: 'Моё путешествие', description: '<p>новый недосохранённый текст</p>' },
        timestamp: Date.now() - 60_000,
      })
    );

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: {
          id: '443',
          name: 'Моё путешествие',
          description: '<p>старый серверный текст</p>',
        } as any,
      })
    );

    await waitFor(() => {
      expect(result.current.hasPendingDraft).toBe(true);
    });
  });

  it('still shows the dialog when the draft has a moved point (lat changed beyond rounding)', async () => {
    await AsyncStorage.setItem(
      draftKey,
      JSON.stringify({
        data: {
          id: '443',
          name: 'same',
          coordsMeTravel: [{ lat: 53.91, lng: 27.5667, address: 'A', categories: [1] }],
        },
        timestamp: Date.now() - 60_000,
      })
    );

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: {
          id: '443',
          name: 'same',
          coordsMeTravel: [{ lat: 53.9, lng: 27.5667, address: 'A', categories: [1] }],
        } as any,
      })
    );

    await waitFor(() => {
      expect(result.current.hasPendingDraft).toBe(true);
    });
  });

  it('does not re-check drafts on subsequent currentData changes (prevents popup on autosave)', async () => {
    await AsyncStorage.setItem(
      draftKey,
      JSON.stringify({ data: { name: 'draft' }, timestamp: Date.now() - 60_000 })
    );

    const { result, rerender } = await renderHook(
      (props: { currentData: any }) =>
        useDraftRecovery({
          ownerId,
          travelId,
          isNew: false,
          enabled: true,
          currentData: props.currentData,
        }),
      {
        initialProps: { currentData: { name: 'server' } },
      }
    );

    await waitFor(() => {
      expect(result.current.hasPendingDraft).toBe(true);
    });

    // Dismiss it.
    await act(async () => {
      await result.current.dismissDraft();
    });

    expect(result.current.hasPendingDraft).toBe(false);

    // Simulate autosave updating localStorage with a new draft and currentData changing.
    await AsyncStorage.setItem(
      draftKey,
      JSON.stringify({ data: { name: 'new-draft' }, timestamp: Date.now() - 1_000 })
    );

    await rerender({ currentData: { name: 'server-after-autosave' } });

    // Because the hook checks only once per draftKey, it must NOT re-enable hasPendingDraft.
    expect(result.current.hasPendingDraft).toBe(false);
  });

  it('saveDraft writes normalized data after debounce and does not flip hasPendingDraft in same session', async () => {
    jest.useFakeTimers();
    const { result, rerender } = await renderHook(
      (props: { currentData: any }) =>
        useDraftRecovery({
          ownerId,
          travelId,
          isNew: false,
          enabled: true,
          currentData: props.currentData,
        }),
      {
        initialProps: { currentData: { name: 'server' } },
      }
    );

    expect(result.current.hasPendingDraft).toBe(false);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(AsyncStorage.getItem).toHaveBeenCalledWith(draftKey);

    await act(() => {
      result.current.saveDraft({ name: 'draft', optional: undefined } as any);
    });

    await act(() => {
      jest.advanceTimersByTime(2100);
    });
    // Flush microtasks from async timer callback.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);

    const stored = await AsyncStorage.getItem(draftKey);
    expect(stored).toBeTruthy();
    const parsed = JSON.parse(stored as string);
    expect(parsed.data).toEqual({ name: 'draft' });

    // Rerender with changed currentData: must not trigger recovery popup.
    AsyncStorage.getItem.mockClear();
    await rerender({ currentData: { name: 'server2' } });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(AsyncStorage.getItem).not.toHaveBeenCalled();
    expect(result.current.hasPendingDraft).toBe(false);

    // timers restored in afterEach
  });

  it('does not flush loaded server data on web pagehide before user edits', async () => {
    setPlatformOs('web');

    await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'draft-on-hide', optional: undefined } as any,
      })
    );

    await act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });

    expect(localStorage.getItem(draftKey)).toBeNull();
  });

  it('keeps a new note draft apart from a new full-article draft (#2666)', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId: null,
        isNew: true,
        enabled: true,
        newDraftKind: 'note',
        currentData: { name: 'server' } as any,
      })
    );

    await act(() => {
      result.current.saveDraft({ name: 'note draft' } as any);
    });
    await act(() => {
      jest.advanceTimersByTime(2100);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(await AsyncStorage.getItem('metravel_travel_draft_u7_new_note')).toBeTruthy();
    expect(await AsyncStorage.getItem('metravel_travel_draft_u7_new')).toBeNull();
  });

  it('uses a stable `_new` key for a new travel (never `_null`)', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId: null,
        isNew: true,
        enabled: true,
        currentData: { name: 'server' } as any,
      })
    );

    await act(() => {
      result.current.saveDraft({ name: 'draft' } as any);
    });
    await act(() => {
      jest.advanceTimersByTime(2100);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(await AsyncStorage.getItem('metravel_travel_draft_u7_new')).toBeTruthy();
    expect(await AsyncStorage.getItem('metravel_travel_draft_u7_null')).toBeNull();
  });

  it('does not write a draft while travelId is unresolved for an existing travel', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId: null,
        isNew: false,
        enabled: true,
        currentData: { name: 'server' } as any,
      })
    );

    await act(() => {
      result.current.saveDraft({ name: 'draft' } as any);
    });
    await act(() => {
      jest.advanceTimersByTime(2100);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem('metravel_travel_draft_u7_null')).toBeNull();
  });

  it('clearDraft cancels a pending autosave debounce so no orphan draft is written', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'server' } as any,
      })
    );

    await act(() => {
      result.current.saveDraft({ name: 'pending' } as any);
    });

    // Clear before the debounce fires (simulates autosave succeeding mid-debounce).
    await act(async () => {
      await result.current.clearDraft();
    });

    await act(() => {
      jest.advanceTimersByTime(2100);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(draftKey)).toBeNull();
  });

  it('persists a pending draft on unmount instead of dropping it (#1511)', async () => {
    // Leaving the screen mid-debounce is exactly when the local draft is the only
    // copy: the autosave payload in flight is older than these keystrokes, and an
    // author typing continuously restarts the 2s timer so it never fires on its own.
    const { result, unmount } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'server' } as any,
      })
    );

    await act(() => {
      result.current.saveDraft({ name: 'typed-then-left' } as any);
    });

    await unmount();

    await waitFor(async () => {
      const stored = await AsyncStorage.getItem(draftKey);
      expect(stored).toBeTruthy();
      expect(JSON.parse(stored as string).data).toEqual({ name: 'typed-then-left' });
    });
  });

  it('writes nothing on unmount once a save has confirmed the data (#1511)', async () => {
    // clearDraft nulls the pending snapshot, so a confirmed form must not
    // resurrect a draft - and with it a false recovery prompt - on unmount.
    const { result, unmount } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'server' } as any,
      })
    );

    await act(() => {
      result.current.saveDraft({ name: 'pending' } as any);
    });

    await act(async () => {
      await result.current.clearDraft();
    });

    AsyncStorage.setItem.mockClear();
    await unmount();

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(draftKey)).toBeNull();
  });

  it('clears the old-key draft on explicit confirmed save before id-sync (F-09 P2)', async () => {
    // Simulate a NEW travel that autosaved: a draft exists under `_new`, then the
    // server id is reflected in the URL so the key transitions to `_<id>`.
    await AsyncStorage.setItem(
      'metravel_travel_draft_u7_new',
      JSON.stringify({ data: { name: 'draft-while-new' }, timestamp: Date.now() - 1_000 })
    );

    const { result, rerender } = await renderHook(
      (props: { travelId: string | null; isNew: boolean }) =>
        useDraftRecovery({
          ownerId,
          travelId: props.travelId,
          isNew: props.isNew,
          enabled: true,
          // The controller reflects the id in the URL only after the form got it.
          currentData: { id: props.travelId ? 777 : null, name: 'server' } as any,
        }),
      {
        initialProps: { travelId: null as string | null, isNew: true },
      }
    );

    // Real confirmed save clears old key before navigation; URL alone proves nothing.
    await act(async () => { await result.current.clearDraft(); });
    await rerender({ travelId: '777', isNew: false });

    await waitFor(() => {
      // The old `_new` draft must be gone so it cannot resurface under `_777`.
      expect(AsyncStorage.removeItem).toHaveBeenCalledWith('metravel_travel_draft_u7_new');
    });

    expect(await AsyncStorage.getItem('metravel_travel_draft_u7_new')).toBeNull();

    // No false recovery prompt under the new key.
    await waitFor(() => {
      expect(result.current.hasPendingDraft).toBe(false);
    });
    expect(await AsyncStorage.getItem('metravel_travel_draft_u7_777')).toBeNull();
  });

  it('retains the unsaved new draft on same-owner navigation to an unrelated existing article', async () => {
    const screen = await renderHook(({ id, isNew, data }) => useDraftRecovery({
      ownerId, travelId: id, isNew, currentData: data as any,
    }), { initialProps: { id: null as string | null, isNew: true, data: { name: 'new A' } as { id?: number; name: string } } });
    await act(() => screen.result.current.saveDraft({ name: 'unconfirmed A' } as any));
    await screen.rerender({ id: '777', isNew: false, data: { id: 777, name: 'unrelated server article' } });
    await waitFor(async () => expect(await AsyncStorage.getItem('metravel_travel_draft_u7_new')).toContain('unconfirmed A'));
    expect(await AsyncStorage.getItem('metravel_travel_draft_u7_777')).toBeNull();
    expect(screen.result.current.hasPendingDraft).toBe(false);
  });

  it('writes the unmount draft under the new key after a `_new` -> `_<id>` flip (#1511)', async () => {
    // The unmount write must follow the key flip, not race it: landing under
    // `_new` after the key-flip cleanup already removed that key would leave an
    // orphan draft that the next `/travel/new` session offers as a recovery
    // prompt containing another article's text (the F-09 class defect).
    const { result, rerender, unmount } = await renderHook(
      (props: { travelId: string | null; isNew: boolean }) =>
        useDraftRecovery({
          ownerId,
          travelId: props.travelId,
          isNew: props.isNew,
          enabled: true,
          currentData: { name: 'server' } as any,
        }),
      { initialProps: { travelId: null as string | null, isNew: true } }
    );

    await rerender({ travelId: '777', isNew: false });

    await act(() => {
      result.current.saveDraft({ name: 'typed-after-flip' } as any);
    });

    await unmount();

    await waitFor(async () => {
      const stored = await AsyncStorage.getItem('metravel_travel_draft_u7_777');
      expect(stored).toBeTruthy();
      expect(JSON.parse(stored as string).data).toEqual({ name: 'typed-after-flip' });
    });

    expect(await AsyncStorage.getItem('metravel_travel_draft_u7_new')).toBeNull();
  });

  it('still recovers a genuine draft saved under the post-transition `_<id>` key (legit recovery preserved)', async () => {
    // After a NEW travel's first save the draft key becomes `_<id>`. If the user
    // edits AFTER that save and leaves before the next autosave, a real draft lives
    // under `_<id>` and MUST still surface as a recovery prompt on reload — the P2
    // fix only suppresses the FALSE draft written during the id-transition, not a
    // genuine post-save edit.
    await AsyncStorage.setItem(
      'metravel_travel_draft_u7_888',
      JSON.stringify({ data: { name: 'edited-after-save' }, timestamp: Date.now() - 1_000 })
    );

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId: '888',
        isNew: false,
        enabled: true,
        currentData: { name: 'server-after-reload' } as any,
      })
    );

    // Let the async storage read inside the mount-check effect resolve and the
    // resulting setState flush.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(result.current.hasPendingDraft).toBe(true);
  });

  it('flushes the latest pending draft on web pagehide', async () => {
    setPlatformOs('web');

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'server-data', optional: undefined } as any,
      })
    );

    await act(() => {
      result.current.saveDraft({ name: 'draft-on-hide', optional: undefined } as any);
    });

    await act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });

    await waitFor(() => {
      const stored = localStorage.getItem(draftKey);
      expect(stored).toBeTruthy();
      expect(JSON.parse(stored as string).data).toEqual({ name: 'draft-on-hide' });
    });
  });

  it('persists the editable draft without recursing into circular runtime values (#1511)', async () => {
    const circularRuntimeValue: Record<string, unknown> = { keep: 'serializable' };
    const nestedRuntimeArray: unknown[] = [
      { keep: 'serializable-array-item' },
    ];
    const accessorRuntimeArray: unknown[] = [
      { keep: 'safe-array-item' },
    ];
    circularRuntimeValue.self = circularRuntimeValue;
    (nestedRuntimeArray[0] as Record<string, unknown>).parent = nestedRuntimeArray;
    nestedRuntimeArray.push(nestedRuntimeArray);
    circularRuntimeValue.items = nestedRuntimeArray;
    Object.defineProperty(circularRuntimeValue, 'navigationGetter', {
      enumerable: true,
      get: () => {
        throw new Error("Couldn't find a navigation context");
      },
    });
    Object.defineProperty(accessorRuntimeArray, '1', {
      enumerable: true,
      get: () => {
        throw new Error('array getter must not run');
      },
    });
    circularRuntimeValue.accessorItems = accessorRuntimeArray;

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'server-data' } as any,
      })
    );

    await act(() => {
      result.current.saveDraft({
        name: 'draft-with-runtime-value',
        runtimeValue: circularRuntimeValue,
      } as any);
    });

    await act(async () => {
      await expect(result.current.flushDraft()).resolves.toBe(true);
    });

    const stored = await AsyncStorage.getItem(draftKey);
    expect(JSON.parse(stored as string).data).toEqual({
      name: 'draft-with-runtime-value',
      runtimeValue: {
        keep: 'serializable',
        items: [{ keep: 'serializable-array-item' }],
        accessorItems: [{ keep: 'safe-array-item' }],
      },
    });
  });

  it('flushes the latest pending draft when Android moves to background', async () => {
    setPlatformOs('android');
    let appStateListener: ((state: string) => void) | undefined;
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((event, listener: any) => {
      if (event === 'change') appStateListener = listener;
      return { remove } as any;
    });

    const { result, unmount } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'server-data' } as any,
      }),
    );

    await act(() => result.current.saveDraft({ name: 'native-background-draft' } as any));
    await act(async () => {
      appStateListener?.('background');
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      draftKey,
      expect.stringContaining('native-background-draft'),
    );
    await unmount();
    expect(remove).toHaveBeenCalled();
  });

  it('exposes local persistence failure until a later draft write succeeds', async () => {
    jest.useFakeTimers();
    const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    AsyncStorage.setItem.mockRejectedValueOnce(new Error('storage full'));
    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'server-data' } as any,
      }),
    );

    await act(() => result.current.saveDraft({ name: 'first edit' } as any));
    await act(async () => {
      jest.advanceTimersByTime(2100);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.storageError?.message).toBe('storage full');
    expect(consoleWarnSpy).toHaveBeenCalledWith('Failed to save draft:', expect.any(Error));

    await act(() => result.current.saveDraft({ name: 'second edit' } as any));
    await act(async () => {
      jest.advanceTimersByTime(2100);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.storageError).toBeNull();
  });

  it('serializes overlapping flushes so the newest draft is written last', async () => {
    let resolveFirstWrite: (() => void) | undefined;
    AsyncStorage.setItem.mockImplementationOnce(
      () => new Promise<void>((resolve) => {
        resolveFirstWrite = resolve;
      }),
    );

    const { result } = await renderHook(() =>
      useDraftRecovery({
        ownerId,
        travelId,
        isNew: false,
        enabled: true,
        currentData: { name: 'server-data' } as any,
      }),
    );

    await act(() => result.current.saveDraft({ name: 'first pending edit' } as any));
    let firstFlush!: Promise<boolean>;
    await act(() => {
      firstFlush = result.current.flushDraft();
    });
    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1));

    await act(() => result.current.saveDraft({ name: 'newest pending edit' } as any));
    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirstWrite?.();
      await firstFlush;
    });

    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(2);
    expect(AsyncStorage.setItem.mock.calls[0][1]).toContain('first pending edit');
    expect(AsyncStorage.setItem.mock.calls[1][1]).toContain('newest pending edit');
  });

  it('does not expose a deferred recovery result after the committed owner changes', async () => {
    await AsyncStorage.setItem(draftKey, JSON.stringify({ data: { name: 'A draft' }, timestamp: Date.now() }));
    const screen = await renderHook(({ owner }) => useDraftRecovery({
      ownerId: owner, travelId, isNew: false, currentData: { name: 'server' } as any,
    }), { initialProps: { owner: ownerId } });
    await waitFor(() => expect(screen.result.current.hasPendingDraft).toBe(true));
    let release!: () => void;
    let entered!: () => void;
    const began = new Promise<void>(resolve => { entered = resolve; });
    AsyncStorage.getItem.mockImplementationOnce(() => new Promise(resolve => {
      entered();
      release = () => resolve(JSON.stringify({ data: { name: 'A draft' }, timestamp: Date.now() }));
    }));
    let recovery!: Promise<any>;
    await act(() => { recovery = screen.result.current.recoverDraft(); });
    await began;
    await screen.rerender({ owner: '8' });
    expect(screen.result.current.hasPendingDraft).toBe(false);
    await act(async () => { release(); expect(await recovery).toBeNull(); });
    expect(screen.result.current.hasPendingDraft).toBe(false);
  });

  it('does not expose a late old-owner storage failure to the new owner', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const screen = await renderHook(({ owner }) => useDraftRecovery({ ownerId: owner, travelId, isNew: false }),
      { initialProps: { owner: ownerId } });
    let reject!: () => void;
    let entered!: () => void;
    const began = new Promise<void>(resolve => { entered = resolve; });
    AsyncStorage.setItem.mockImplementationOnce(() => new Promise((_resolve, fail) => {
      entered();
      reject = () => fail(new Error('old owner quota'));
    }));
    await act(() => screen.result.current.saveDraft({ name: 'A edit' } as any));
    let flush!: Promise<boolean>;
    await act(() => { flush = screen.result.current.flushDraft(); });
    await began;
    await screen.rerender({ owner: '8' });
    await act(async () => { reject(); expect(await flush).toBe(false); });
    expect(warn).toHaveBeenCalledWith('Failed to save draft:', expect.any(Error));
    expect(screen.result.current.storageError).toBeNull();
    await act(() => screen.result.current.saveDraft({ name: 'B edit' } as any));
    await act(async () => { expect(await screen.result.current.flushDraft()).toBe(true); });
    expect(await AsyncStorage.getItem('metravel_travel_draft_u8_443')).toContain('B edit');
    expect(screen.result.current.storageError).toBeNull();
  });

  it.each(['owner ABA', 'disable/re-enable'])('rejects stale retained clear/save after %s', async mode => {
    const screen = await renderHook(({ owner, enabled }) => useDraftRecovery({ ownerId: owner, travelId, isNew: false, enabled }),
      { initialProps: { owner: ownerId, enabled: true } });
    const old = screen.result.current;
    await screen.rerender({ owner: mode === 'owner ABA' ? '8' : ownerId, enabled: mode === 'owner ABA' });
    await screen.rerender({ owner: ownerId, enabled: true });
    await act(() => screen.result.current.saveDraft({ name: 'new lifetime edit' } as any));
    await act(async () => { await old.clearDraft(); });
    await act(() => old.saveDraft({ name: 'obsolete lifetime' } as any));
    await act(async () => { expect(await screen.result.current.flushDraft()).toBe(true); });
    expect(await AsyncStorage.getItem(draftKey)).toContain('new lifetime edit');
    expect(await AsyncStorage.getItem(draftKey)).not.toContain('obsolete lifetime');
  });

  it.each(['owner ABA', 'disable/re-enable'])('does not expose late same-key old-lifetime failure after %s', async mode => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const screen = await renderHook(({ owner, enabled }) => useDraftRecovery({ ownerId: owner, travelId, isNew: false, enabled }),
      { initialProps: { owner: ownerId, enabled: true } });
    let entered!: () => void;
    let reject!: () => void;
    const began = new Promise<void>(resolve => { entered = resolve; });
    AsyncStorage.setItem.mockImplementationOnce(() => new Promise((_resolve, fail) => {
      entered();
      reject = () => fail(new Error('old lifetime quota'));
    }));
    await act(() => screen.result.current.saveDraft({ name: 'old edit' } as any));
    let oldFlush!: Promise<boolean>;
    await act(() => { oldFlush = screen.result.current.flushDraft(); });
    await began;
    await screen.rerender({ owner: mode === 'owner ABA' ? '8' : ownerId, enabled: mode === 'owner ABA' });
    await screen.rerender({ owner: ownerId, enabled: true });
    await act(() => screen.result.current.saveDraft({ name: 'new edit' } as any));
    await act(async () => { reject(); expect(await oldFlush).toBe(false); });
    expect(warn).toHaveBeenCalledWith('Failed to save draft:', expect.any(Error));
    expect(screen.result.current.storageError).toBeNull();
    await act(async () => { expect(await screen.result.current.flushDraft()).toBe(true); });
    expect(await AsyncStorage.getItem(draftKey)).toContain('new edit');
  });

  describe('switching articles and accounts (#3212)', () => {
    const flushMicrotasks = async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };

    const writesOf = (text: string) => AsyncStorage.setItem.mock.calls
      .filter(([, value]) => String(value).includes(text))
      .map(([key]) => String(key));

    it('keeps the draft of article A when the editor switches to article B and offers it on return', async () => {
      // The tab screen is reused: the hook sees `_A` -> `_B` as a key change, and
      // the first render after the switch still carries A's form data (B loads
      // asynchronously), so the controller calls saveDraft(A) under B's key.
      const formA = { id: 101, name: 'A offline edit' };
      const { result, rerender } = await renderHook(
        (props: { travelId: string; currentData: any }) =>
          useDraftRecovery({
            ownerId: '7',
            travelId: props.travelId,
            isNew: false,
            enabled: true,
            currentData: props.currentData,
          }),
        { initialProps: { travelId: '101', currentData: { id: 101, name: 'A server' } } },
      );
      await flushMicrotasks();

      await act(() => result.current.saveDraft(formA as any));

      await rerender({ travelId: '202', currentData: formA });
      await act(() => result.current.saveDraft(formA as any));
      await rerender({ travelId: '202', currentData: { id: 202, name: 'B server' } });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2_200));
      });

      // Item 3 of the card: A's text never lands under B's key.
      expect(writesOf('A offline edit').some((key) => key.endsWith('_202'))).toBe(false);
      expect(writesOf('A offline edit').some((key) => key.endsWith('_101'))).toBe(true);
      expect(result.current.hasPendingDraft).toBe(false);

      await rerender({ travelId: '101', currentData: { id: 101, name: 'A server' } });
      await flushMicrotasks();

      expect(result.current.hasPendingDraft).toBe(true);
      await act(async () => {
        expect(await result.current.recoverDraft()).toEqual(formA);
      });
    });

    it('does not offer or delete another account’s new-article draft on a shared device', async () => {
      const first = await renderHook(() =>
        useDraftRecovery({ ownerId: '7', travelId: null, isNew: true, enabled: true, currentData: { name: '' } as any }),
      );
      await act(() => first.result.current.saveDraft({ name: 'Text of account A' } as any));
      // Logout unmounts the editor; the pending snapshot is persisted for A.
      await first.unmount();
      await flushMicrotasks();
      const keyOfA = writesOf('Text of account A')[0];
      expect(keyOfA).toBeTruthy();

      AsyncStorage.removeItem.mockClear();
      const second = await renderHook(() =>
        useDraftRecovery({ ownerId: '8', travelId: null, isNew: true, enabled: true, currentData: { name: '' } as any }),
      );
      await flushMicrotasks();
      expect(second.result.current.hasPendingDraft).toBe(false);
      await act(async () => {
        await second.result.current.dismissDraft();
        await second.result.current.clearDraft();
      });
      expect(AsyncStorage.removeItem).not.toHaveBeenCalledWith(keyOfA);
      expect(await AsyncStorage.getItem(keyOfA)).toContain('Text of account A');
      await second.unmount();

      const again = await renderHook(() =>
        useDraftRecovery({ ownerId: '7', travelId: null, isNew: true, enabled: true, currentData: { name: '' } as any }),
      );
      await flushMicrotasks();
      expect(again.result.current.hasPendingDraft).toBe(true);
    });

    it('keeps the `_new` draft when the editor moves from a new article to another existing one', async () => {
      const { result, rerender } = await renderHook(
        (props: { travelId: string | null; isNew: boolean; currentData: any }) =>
          useDraftRecovery({ ownerId: '7', ...props, enabled: true }),
        { initialProps: { travelId: null as string | null, isNew: true, currentData: { name: '' } } },
      );
      await act(() => result.current.saveDraft({ name: 'unsaved new article' } as any));
      // Opening article 303 while the new article never got an id.
      await rerender({ travelId: '303', isNew: false, currentData: { name: 'unsaved new article' } });
      await flushMicrotasks();

      const [newKey] = writesOf('unsaved new article');
      expect(newKey).toMatch(/_new$/);
      expect(await AsyncStorage.getItem(newKey)).toContain('unsaved new article');
    });

    it('does not show a legacy draft without an owner and expires it after 24 hours', async () => {
      await AsyncStorage.setItem('metravel_travel_draft_new', JSON.stringify({ data: { name: 'whose?' }, timestamp: Date.now() - 60_000 }));
      await AsyncStorage.setItem('metravel_travel_draft_404', JSON.stringify({ data: { name: 'old' }, timestamp: Date.now() - 25 * 3_600_000 }));

      const fresh = await renderHook(() =>
        useDraftRecovery({ ownerId: '7', travelId: null, isNew: true, enabled: true, currentData: { name: '' } as any }),
      );
      const expired = await renderHook(() =>
        useDraftRecovery({ ownerId: '7', travelId: '404', isNew: false, enabled: true, currentData: { id: 404, name: 'server' } as any }),
      );
      await flushMicrotasks();

      expect(fresh.result.current.hasPendingDraft).toBe(false);
      expect(expired.result.current.hasPendingDraft).toBe(false);
      expect(await AsyncStorage.getItem('metravel_travel_draft_new')).toContain('whose?');
      expect(await AsyncStorage.getItem('metravel_travel_draft_404')).toBeNull();
    });
  });
});
