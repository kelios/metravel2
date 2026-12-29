import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Память «об этой награде игроку уже сказано» (#5291).
 *
 * Сервер отдаёт в `recently_earned` всё, что выдано за сутки, — это «недавнее», а
 * не «новое». Пока показанное помнила только страница, каждая перезагрузка в эти
 * сутки снова объявляла «Новый значок!»: на финале следующего квеста, при
 * повторном открытии пройденного. Объявление делается один раз на пользователя и
 * устройство, поэтому отметка лежит в постоянном хранилище рядом с ключом
 * пользователя.
 *
 * Хранилище недоступно (приватный режим Safari) — остаётся память процесса:
 * повтор возможен только после перезагрузки, как до #5291.
 */

const STORAGE_PREFIX = 'metravel:awardToastSeen:v1:';
/** Окно «недавнего» у сервера — сутки; запись живёт дольше с запасом на часы устройства. */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export interface SeenAwards {
  has(awardKey: string): boolean;
  /** Отмечает награду показанной и сохраняет отметку. */
  add(awardKey: string): void;
}

const loaded = new Map<string, SeenAwards>();
const loading = new Map<string, Promise<SeenAwards>>();

function parseStored(raw: string | null, now: number): Map<string, number> {
  const seen = new Map<string, number>();
  if (!raw) return seen;
  try {
    const stored: unknown = JSON.parse(raw);
    if (!stored || typeof stored !== 'object') return seen;
    for (const [awardKey, seenAt] of Object.entries(stored as Record<string, unknown>)) {
      if (typeof seenAt === 'number' && now - seenAt < KEEP_MS) seen.set(awardKey, seenAt);
    }
  } catch {
    // Испорченная запись равна пустой: награду объявим ещё раз, но не упадём.
  }
  return seen;
}

function createSeenAwards(owner: string, seen: Map<string, number>): SeenAwards {
  return {
    has: (awardKey) => seen.has(awardKey),
    add: (awardKey) => {
      if (seen.has(awardKey)) return;
      seen.set(awardKey, Date.now());
      AsyncStorage.setItem(STORAGE_PREFIX + owner, JSON.stringify(Object.fromEntries(seen))).catch(() => {});
    },
  };
}

/** Уже прочитанная память пользователя — без ожидания; `null`, пока не прочитана. */
export function peekSeenAwards(owner: string): SeenAwards | null {
  return loaded.get(owner) ?? null;
}

export function loadSeenAwards(owner: string): Promise<SeenAwards> {
  const ready = loaded.get(owner);
  if (ready) return Promise.resolve(ready);
  let load = loading.get(owner);
  if (!load) {
    load = AsyncStorage.getItem(STORAGE_PREFIX + owner)
      .catch(() => null)
      .then((raw) => {
        const seen = createSeenAwards(owner, parseStored(raw, Date.now()));
        loaded.set(owner, seen);
        loading.delete(owner);
        return seen;
      });
    loading.set(owner, load);
  }
  return load;
}

/** Ключ выдачи значка: повторная выдача (другая дата) — новое событие. */
export const badgeAwardKey = (badgeId: number, earnedAt: string): string => `badge:${badgeId}:${earnedAt}`;

export const placeFirstAwardKey = (placeBadgeId: number): string => `place-first:${placeBadgeId}`;

/** Тест изображает перезагрузку страницы: память процесса пуста, хранилище на месте. */
export function __resetSeenAwardsMemoryForTests(): void {
  if (process.env.NODE_ENV !== 'test') return;
  loaded.clear();
  loading.clear();
}
