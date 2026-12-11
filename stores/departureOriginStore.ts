// #3567: выбранный город отправления («Откуда едем») переживает перезагрузку и
// общий для каталога и карты. `null` — человек не выбирал. Адрес страницы
// важнее сохранённого выбора: его разрешает `useDepartureOrigin`.
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'

import { normalizeDepartureOrigin, type DepartureOrigin } from '@/utils/departureOrigin'
import { DEPARTURE_ORIGIN_STORAGE_KEY } from '@/utils/mapStartupStorage'

interface DepartureOriginState {
  origin: DepartureOrigin | null
  setOrigin: (origin: DepartureOrigin | null) => void
}

export const useDepartureOriginStore = create<DepartureOriginState>()(
  persist(
    (set) => ({
      origin: null,
      setOrigin: (origin) => set({ origin: normalizeDepartureOrigin(origin) }),
    }),
    {
      name: DEPARTURE_ORIGIN_STORAGE_KEY,
      storage: createJSONStorage(() => (Platform.OS === 'web' && typeof localStorage !== 'undefined' ? localStorage : AsyncStorage)),
      partialize: (state) => ({ origin: state.origin }),
      merge: (persisted, current) => ({
        ...current,
        origin: normalizeDepartureOrigin((persisted as { origin?: unknown } | undefined)?.origin),
      }),
    },
  ),
)
