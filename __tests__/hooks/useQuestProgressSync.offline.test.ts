// Офлайн-синхронизация прогресса квеста (баг sasino-stilo 2026-07-28: игрок
// прошёл маршрут ~1.5 часа без стабильной сети, на сервере остался только
// {"intro":"start"}). Раньше flushSync обнулял pendingDataRef ДО запроса, а
// catch только логировал — упавшее сохранение выбрасывало ответы навсегда.
//
// Тесты живут отдельным файлом: они работают на фейковых таймерах, а в этом
// окружении (jest-expo + RNTL + test renderer) фейковые таймеры ломают
// `waitFor` в последующих тестах того же файла.
import { AppState } from 'react-native';
import { renderHook, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

let mockIsConnected = true;

jest.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({
    isConnected: mockIsConnected,
    isInternetReachable: mockIsConnected,
    type: 'unknown',
  }),
}));

const mockReadOrCreateProgress = jest.fn();
const mockFetchQuestProgress = jest.fn();
const mockUpdateProgress = jest.fn();

jest.mock('@/api/quests', () => ({
  fetchQuestsList: jest.fn(),
  fetchQuestByQuestId: jest.fn(),
  fetchQuestReviews: jest.fn(),
  // #1905: чтение → слияние → запись сериализованы очередью писателей квеста;
  // мок отдаёт задаче серверную запись ровно как настоящий `withQuestProgress`.
  withQuestProgress: (questId: string, task: (progress: any) => Promise<unknown>) =>
    Promise.resolve(mockReadOrCreateProgress(questId)).then((progress) => task(progress)),
  fetchQuestProgress: (...args: any[]) => mockFetchQuestProgress(...args),
  updateProgress: (...args: any[]) => mockUpdateProgress(...args),
  deleteProgress: jest.fn(),
}));

import { useQuestProgressSync } from '@/hooks/useQuestsApi';
import { useAuthStore } from '@/stores/authStore';
import {
  QUEST_PROGRESS_QUEUE_KEY,
  __resetQuestProgressQueue,
} from '@/utils/questProgressQueue';

const API_PROGRESS = {
  id: 42,
  quest: 1,
  user: 10,
  current_index: 2,
  unlocked_index: 3,
  answers: { 'step-1': 'дракон' },
  attempts: { 'step-1': 1 },
  hints: {},
  show_map: true,
  completed: false,
  completed_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const SERVER_UPDATED_AT = Date.parse(API_PROGRESS.updated_at);

const OFFLINE_ANSWER = {
  currentIndex: 4,
  unlockedIndex: 5,
  answers: { intro: 'start', 'step-1': 'дракон', 'step-2': 'костёл' },
  attempts: { 'step-2': 2 },
  hints: {},
  showMap: true,
  updatedAt: SERVER_UPDATED_AT + 60_000,
  answeredAt: { 'step-2': SERVER_UPDATED_AT + 60_000 },
};

// Что реально уходит на сервер: слияние отложенного ответа с серверной записью
// (у сервера свои attempts по step-1 — они не должны потеряться).
const MERGED_PAYLOAD = {
  current_index: 4,
  unlocked_index: 5,
  answers: { intro: 'start', 'step-1': 'дракон', 'step-2': 'костёл' },
  attempts: { 'step-1': 1, 'step-2': 2 },
  hints: {},
  show_map: true,
  completed: false,
  early_finish: false,
  skipped: {},
};

const OFFLINE_ERROR = () => new Error('Network request failed');

/** Даёт отработать промисам запросов между шагами фейковых таймеров. */
const flushMicrotasks = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

/** Проматывает дебаунс/бэкофф и догоняет промис запроса. */
const advance = async (ms: number) => {
  await act(() => {
    jest.advanceTimersByTime(ms);
  });
  await flushMicrotasks();
};

/** Маунт с уже загруженным серверным прогрессом (id=42). */
const mountLoadedSync = async () => {
  const rendered = await renderHook(() => useQuestProgressSync('krakow-dragon', true));
  await flushMicrotasks();
  return rendered;
};

describe('useQuestProgressSync — офлайн-прохождение', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetQuestProgressQueue();
    void AsyncStorage.removeItem(QUEST_PROGRESS_QUEUE_KEY);
    mockReadOrCreateProgress.mockReset();
    mockFetchQuestProgress.mockReset();
    mockUpdateProgress.mockReset();
    // Чтение при маунте отдаёт существующую запись: эти тесты про уже начатое
    // прохождение. Сценарии «прогресса ещё нет» живут отдельным describe ниже.
    mockFetchQuestProgress.mockResolvedValue(API_PROGRESS);
    // Перед каждым PATCH хук забирает актуальное серверное состояние (защита от
    // затирания параллельного устройства) — GET должен отвечать на любом флаше.
    mockReadOrCreateProgress.mockResolvedValue(API_PROGRESS);
    // Отложенный прогресс переживает неудачное сохранение и дожимается флашем на
    // размонтировании, поэтому мок обязан оставаться thenable и без Once-значений.
    mockUpdateProgress.mockResolvedValue(API_PROGRESS);
    mockIsConnected = true;
  });

  afterEach(() => {
    // Реальные таймеры обязательно ДО cleanup RNTL: с фейковыми его размонтирование
    // виснет до jest-таймаута.
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('retries a failed save instead of dropping the pending answer', async () => {
    const { result } = await mountLoadedSync();

    mockUpdateProgress
      .mockRejectedValueOnce(OFFLINE_ERROR())
      .mockResolvedValueOnce({ ...API_PROGRESS, ...MERGED_PAYLOAD });

    await act(() => {
      result.current.saveProgress(OFFLINE_ANSWER);
    });

    // Дебаунс — первый (упавший) запрос.
    await advance(2000);
    expect(mockUpdateProgress).toHaveBeenCalledTimes(1);

    // Бэкофф — ответ уходит повторно с теми же данными, а не теряется.
    await advance(2000);
    expect(mockUpdateProgress).toHaveBeenCalledTimes(2);
    expect(mockUpdateProgress).toHaveBeenLastCalledWith(42, MERGED_PAYLOAD, expect.objectContaining({ owner: expect.any(String), assertCurrent: expect.any(Function) }), expect.objectContaining({ isCurrent: expect.any(Function), assertCurrent: expect.any(Function) }));

    // Очередь пуста — лишних запросов больше нет.
    await advance(120000);
    expect(mockUpdateProgress).toHaveBeenCalledTimes(2);
    expect(result.current.progress?.answers).toEqual(OFFLINE_ANSWER.answers);
  });

  // #1922: до очереди на диске отложенный снапшот жил только в ref-е экрана.
  // Уход с квеста делал одну попытку отправки, и в офлайне прохождение
  // оставалось на телефоне — в «Пройденных» его не было, пока игрок не откроет
  // ТОТ ЖЕ квест в сети.
  it('кладёт непрошедший снапшот в очередь на диске — уход с квеста его больше не теряет', async () => {
    mockIsConnected = false;
    const { result, unmount } = await mountLoadedSync();

    mockUpdateProgress.mockRejectedValue(OFFLINE_ERROR());

    await act(() => {
      result.current.saveProgress(OFFLINE_ANSWER);
    });
    await advance(2000);
    expect(mockUpdateProgress).toHaveBeenCalledTimes(1);

    await unmount();
    await flushMicrotasks();

    const raw = await AsyncStorage.getItem(QUEST_PROGRESS_QUEUE_KEY);
    const queued = raw ? JSON.parse(raw) : [];
    expect(queued).toHaveLength(1);
    expect(queued[0].questId).toBe('krakow-dragon');
    expect(queued[0].snapshot.answers).toEqual(OFFLINE_ANSWER.answers);
  });

  // #1922: очередь переживает экран, поэтому «Начать заново» обязано снять
  // запись и с диска — иначе удалённое прохождение воскресло бы при следующем
  // пробуждении очереди.
  it('«Начать заново» снимает запись с дисковой очереди', async () => {
    mockIsConnected = false;
    const { result } = await mountLoadedSync();

    mockUpdateProgress.mockRejectedValue(OFFLINE_ERROR());

    await act(() => {
      result.current.saveProgress(OFFLINE_ANSWER);
    });
    await advance(2000);
    expect(JSON.parse((await AsyncStorage.getItem(QUEST_PROGRESS_QUEUE_KEY)) ?? '[]')).toHaveLength(1);

    await act(async () => {
      await result.current.resetProgress();
    });
    await flushMicrotasks();

    expect(JSON.parse((await AsyncStorage.getItem(QUEST_PROGRESS_QUEUE_KEY)) ?? '[]')).toHaveLength(0);
  });

  // Экран могли открыть холодным — тогда в этом маунте не было ни одного
  // сохранения, и владельца записи знает только стор. Без этого отката «Начать
  // заново» оставляло запись на диске, и она воскрешала сброшенное прохождение.
  it('«Начать заново» снимает запись владельца и без единого сохранения в этом маунте', async () => {
    const authSnapshot = useAuthStore.getState();
    useAuthStore.setState({ isAuthenticated: true, userId: '169' });
    await AsyncStorage.setItem(
      QUEST_PROGRESS_QUEUE_KEY,
      JSON.stringify([
        {
          questId: 'krakow-dragon',
          ownerId: '169',
          snapshot: OFFLINE_ANSWER,
          queuedAt: Date.now(),
        },
      ]),
    );
    __resetQuestProgressQueue();

    try {
      const { result } = await mountLoadedSync();

      await act(async () => {
        await result.current.resetProgress();
      });
      await flushMicrotasks();

      expect(JSON.parse((await AsyncStorage.getItem(QUEST_PROGRESS_QUEUE_KEY)) ?? '[]')).toHaveLength(0);
    } finally {
      useAuthStore.setState({
        isAuthenticated: authSnapshot.isAuthenticated,
        userId: authSnapshot.userId,
      });
    }
  });

  it('flushes the offline answer to the server once the network is back', async () => {
    mockIsConnected = false;
    const { result, rerender } = await mountLoadedSync();

    mockUpdateProgress
      .mockRejectedValueOnce(OFFLINE_ERROR())
      .mockResolvedValueOnce({ ...API_PROGRESS, ...MERGED_PAYLOAD });

    await act(() => {
      result.current.saveProgress(OFFLINE_ANSWER);
    });
    await advance(2000);
    expect(mockUpdateProgress).toHaveBeenCalledTimes(1);

    // Сеть вернулась — отложенный прогресс уходит сразу, не дожидаясь бэкоффа.
    mockIsConnected = true;
    await rerender(undefined);
    await flushMicrotasks();

    expect(mockUpdateProgress).toHaveBeenCalledTimes(2);
    expect(mockUpdateProgress).toHaveBeenLastCalledWith(42, expect.objectContaining({
      answers: OFFLINE_ANSWER.answers,
    }), expect.objectContaining({ owner: expect.any(String), assertCurrent: expect.any(Function) }), expect.objectContaining({ isCurrent: expect.any(Function), assertCurrent: expect.any(Function) }));
    expect(result.current.progress?.answers).toEqual(OFFLINE_ANSWER.answers);
  });

  it('flushes the offline answer when the app returns to active', async () => {
    const appStateListeners: Array<(state: string) => void> = [];
    const addEventListenerSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((event: string, handler: any) => {
        if (event === 'change') appStateListeners.push(handler);
        return { remove: jest.fn() } as any;
      });

    try {
      const { result } = await mountLoadedSync();

      mockUpdateProgress
        .mockRejectedValueOnce(OFFLINE_ERROR())
        .mockResolvedValueOnce({ ...API_PROGRESS, ...MERGED_PAYLOAD });

      await act(() => {
        result.current.saveProgress(OFFLINE_ANSWER);
      });
      await advance(2000);
      expect(mockUpdateProgress).toHaveBeenCalledTimes(1);

      await act(() => {
        appStateListeners.forEach((listener) => listener('active'));
      });
      await flushMicrotasks();

      expect(mockUpdateProgress).toHaveBeenCalledTimes(2);
      expect(mockUpdateProgress).toHaveBeenLastCalledWith(42, expect.objectContaining({
        answers: OFFLINE_ANSWER.answers,
      }), expect.objectContaining({ owner: expect.any(String), assertCurrent: expect.any(Function) }), expect.objectContaining({ isCurrent: expect.any(Function), assertCurrent: expect.any(Function) }));
    } finally {
      addEventListenerSpy.mockRestore();
    }
  });

  it('не затирает ответы параллельного устройства: PATCH уходит слитым', async () => {
    // Телефон A был офлайн со своими шагами, телефон B за это время записал свои.
    const serverFromOtherDevice = {
      ...API_PROGRESS,
      current_index: 6,
      unlocked_index: 6,
      answers: { intro: 'start', 'step-4': 'ратуша', 'step-5': 'мост' },
      attempts: { 'step-4': 3 },
      hints: { 'step-4': true },
      updated_at: new Date(SERVER_UPDATED_AT).toISOString(),
    };
    mockReadOrCreateProgress.mockResolvedValue(serverFromOtherDevice);

    const { result } = await mountLoadedSync();

    await act(() => {
      result.current.saveProgress(OFFLINE_ANSWER);
    });
    await advance(2000);

    expect(mockUpdateProgress).toHaveBeenCalledTimes(1);
    const [, payload] = mockUpdateProgress.mock.calls[0];
    // Ни один ответ не потерян: {1,2,3} устройства A + {4,5} устройства B.
    expect(payload.answers).toEqual({
      intro: 'start',
      'step-1': 'дракон',
      'step-2': 'костёл',
      'step-4': 'ратуша',
      'step-5': 'мост',
    });
    expect(payload.attempts).toEqual({ 'step-2': 2, 'step-4': 3 });
    expect(payload.hints).toEqual({ 'step-4': true });
    expect(payload.unlocked_index).toBe(6);
    // Курсор — за более свежей стороной (A вернулся из офлайна позже).
    expect(payload.current_index).toBe(4);
  });

  it('не шлёт PATCH, если сервер уже знает всё из очереди', async () => {
    mockReadOrCreateProgress.mockResolvedValue({
      ...API_PROGRESS,
      current_index: OFFLINE_ANSWER.currentIndex,
      unlocked_index: OFFLINE_ANSWER.unlockedIndex,
      answers: OFFLINE_ANSWER.answers,
      attempts: OFFLINE_ANSWER.attempts,
      hints: {},
      show_map: true,
      updated_at: new Date(OFFLINE_ANSWER.updatedAt).toISOString(),
    });

    const { result } = await mountLoadedSync();

    await act(() => {
      result.current.saveProgress(OFFLINE_ANSWER);
    });
    await advance(2000);

    expect(mockUpdateProgress).not.toHaveBeenCalled();
    expect(result.current.progress?.answers).toEqual(OFFLINE_ANSWER.answers);
  });

  it('keeps a newer answer pending when it lands during an in-flight save', async () => {
    const { result } = await mountLoadedSync();

    let resolveFirst: (value: unknown) => void = () => {};
    mockUpdateProgress
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ ...API_PROGRESS, ...MERGED_PAYLOAD });

    await act(() => {
      result.current.saveProgress({ ...OFFLINE_ANSWER, answers: { intro: 'start' } });
    });
    await advance(2000);
    expect(mockUpdateProgress).toHaveBeenCalledTimes(1);

    // Игрок отвечает, пока первый запрос ещё в полёте.
    await act(() => {
      result.current.saveProgress(OFFLINE_ANSWER);
    });
    await act(async () => {
      resolveFirst(API_PROGRESS);
      await Promise.resolve();
      await Promise.resolve();
    });

    await advance(2000);
    expect(mockUpdateProgress).toHaveBeenLastCalledWith(42, expect.objectContaining({
      answers: OFFLINE_ANSWER.answers,
    }), expect.objectContaining({ owner: expect.any(String), assertCurrent: expect.any(Function) }), expect.objectContaining({ isCurrent: expect.any(Function), assertCurrent: expect.any(Function) }));
  });

  it('does not drop an answer made before the read of the progress returns', async () => {
    // Ответ, сделанный пока чтение прогресса ещё в полёте, раньше молча
    // выбрасывался (saveProgress выходил по !progressIdRef.current). Теперь он
    // уходит своим флашем: строку создаст сам флаш, ждать чтения незачем.
    let resolveRead: (value: unknown) => void = () => {};
    mockFetchQuestProgress.mockImplementationOnce(
      () => new Promise((resolve) => { resolveRead = resolve; }),
    );

    const { result } = await renderHook(() => useQuestProgressSync('krakow-dragon', true));
    await flushMicrotasks();

    await act(() => {
      result.current.saveProgress(OFFLINE_ANSWER);
    });
    await advance(2000);

    expect(mockUpdateProgress).toHaveBeenCalledWith(42, expect.objectContaining({
      answers: OFFLINE_ANSWER.answers,
    }), expect.objectContaining({ owner: expect.any(String), assertCurrent: expect.any(Function) }), expect.objectContaining({ isCurrent: expect.any(Function), assertCurrent: expect.any(Function) }));

    // Запоздавшее чтение не плодит второй PATCH: очередь уже пуста.
    await act(async () => {
      resolveRead(API_PROGRESS);
      await Promise.resolve();
      await Promise.resolve();
    });
    await advance(2000);
    expect(mockUpdateProgress).toHaveBeenCalledTimes(1);
  });
});

// Открытие экрана квеста прохождением не является: до #1803 строка
// `quest_progress` создавалась при загрузке экрана, и 8 записей прода из 48
// оказались просмотрами без единого действия игрока.
describe('useQuestProgressSync — экран открыт, прохождение не начато', () => {
  const EMPTY_SNAPSHOT = {
    currentIndex: 0,
    unlockedIndex: 0,
    answers: {},
    attempts: {},
    hints: {},
    showMap: true,
  };

  const FIRST_ANSWER = {
    ...EMPTY_SNAPSHOT,
    answers: { intro: 'start' },
    updatedAt: SERVER_UPDATED_AT + 60_000,
    answeredAt: { intro: SERVER_UPDATED_AT + 60_000 },
  };

  beforeEach(() => {
    jest.useFakeTimers();
    mockReadOrCreateProgress.mockReset();
    mockFetchQuestProgress.mockReset();
    mockUpdateProgress.mockReset();
    // Прохождения ещё нет: чтение отвечает пустотой, а не создаёт запись.
    mockFetchQuestProgress.mockResolvedValue(null);
    mockReadOrCreateProgress.mockResolvedValue({
      ...API_PROGRESS,
      current_index: 0,
      unlocked_index: 0,
      answers: {},
      attempts: {},
    });
    mockUpdateProgress.mockResolvedValue(API_PROGRESS);
    mockIsConnected = true;
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('reads the progress on mount and never creates it', async () => {
    const { result } = await renderHook(() => useQuestProgressSync('krakow-dragon', true));
    await flushMicrotasks();

    expect(mockFetchQuestProgress).toHaveBeenCalledWith('krakow-dragon', expect.objectContaining({ owner: expect.any(String) }));
    expect(mockReadOrCreateProgress).not.toHaveBeenCalled();
    expect(result.current.progress).toBeNull();
  });

  it('keeps the empty snapshot of an untouched screen off the server', async () => {
    const { result } = await renderHook(() => useQuestProgressSync('krakow-dragon', true));
    await flushMicrotasks();

    // Ровно то, что шлёт визард первым рендером: нули и пустые словари.
    await act(() => {
      result.current.saveProgress(EMPTY_SNAPSHOT);
    });
    await advance(2000);
    await advance(120000);

    expect(mockReadOrCreateProgress).not.toHaveBeenCalled();
    expect(mockUpdateProgress).not.toHaveBeenCalled();
  });

  it('creates the row on the first real action', async () => {
    const { result } = await renderHook(() => useQuestProgressSync('krakow-dragon', true));
    await flushMicrotasks();

    await act(() => {
      result.current.saveProgress(EMPTY_SNAPSHOT);
    });
    await advance(2000);
    expect(mockReadOrCreateProgress).not.toHaveBeenCalled();

    // Игрок нажал «Начать квест» — визард пишет ответ на intro.
    await act(() => {
      result.current.saveProgress(FIRST_ANSWER);
    });
    await advance(2000);

    expect(mockReadOrCreateProgress).toHaveBeenCalledWith('krakow-dragon');
    expect(mockUpdateProgress).toHaveBeenCalledWith(42, expect.objectContaining({
      answers: { intro: 'start' },
    }), expect.objectContaining({ owner: expect.any(String), assertCurrent: expect.any(Function) }), expect.objectContaining({ isCurrent: expect.any(Function), assertCurrent: expect.any(Function) }));
  });

  it('treats moving off the first step as a start even without answers', async () => {
    const { result } = await renderHook(() => useQuestProgressSync('krakow-dragon', true));
    await flushMicrotasks();

    await act(() => {
      result.current.saveProgress({ ...EMPTY_SNAPSHOT, currentIndex: 1, unlockedIndex: 1 });
    });
    await advance(2000);

    expect(mockReadOrCreateProgress).toHaveBeenCalledWith('krakow-dragon');
  });
});

// An authenticated progress hook is bound to a verified store identity.
beforeEach(() => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '169' }))
