// stores/tripGamesKitStore.ts
// Выбор в «Наборе в дорогу» планировщика (#4282): «кто едет» и снятые пункты, по поездке.
// Это настройка показа на устройстве, а не данные поездки: серверных полей нет (Task
// Contract карточки), поэтому участники поездки выбирают набор каждый для себя.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { TRIP_KIT_COMPANIES, type TripKitCompany } from '@/components/games/slot/tripKitRules'

export const TRIP_GAMES_KIT_STORAGE_KEY = 'metravel_trip_games_kit_v1'

export type TripGamesKitChoice = { company: TripKitCompany | null; removed: string[] }

const EMPTY_CHOICE: TripGamesKitChoice = { company: null, removed: [] }
/** Держим выбор только по последним поездкам: хранилище не растёт бесконечно. */
const MAX_TRIPS = 30

type TripGamesKitState = {
  byTrip: Record<string, TripGamesKitChoice>
  setCompany: (tripId: string, company: TripKitCompany | null) => void
  toggleRemoved: (tripId: string, key: string) => void
}

function withChoice(
  byTrip: Record<string, TripGamesKitChoice>,
  tripId: string,
  change: (choice: TripGamesKitChoice) => TripGamesKitChoice,
): Record<string, TripGamesKitChoice> {
  const { [tripId]: current = EMPTY_CHOICE, ...rest } = byTrip
  const kept = Object.keys(rest).slice(-(MAX_TRIPS - 1))
  const next: Record<string, TripGamesKitChoice> = {}
  for (const id of kept) next[id] = rest[id]
  next[tripId] = change(current)
  return next
}

function parseChoice(value: unknown): TripGamesKitChoice | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as { company?: unknown; removed?: unknown }
  const company = TRIP_KIT_COMPANIES.includes(raw.company as TripKitCompany) ? raw.company as TripKitCompany : null
  const removed = Array.isArray(raw.removed) ? raw.removed.filter((key): key is string => typeof key === 'string').slice(0, 100) : []
  return { company, removed }
}

export const useTripGamesKitStore = create<TripGamesKitState>()(
  persist(
    (set) => ({
      byTrip: {},
      setCompany: (tripId, company) =>
        set((state) => ({ byTrip: withChoice(state.byTrip, tripId, (choice) => ({ ...choice, company })) })),
      toggleRemoved: (tripId, key) =>
        set((state) => ({
          byTrip: withChoice(state.byTrip, tripId, (choice) => ({
            ...choice,
            removed: choice.removed.includes(key) ? choice.removed.filter((item) => item !== key) : [...choice.removed, key],
          })),
        })),
    }),
    {
      name: TRIP_GAMES_KIT_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => {
        if (Platform.OS === 'web' && typeof localStorage !== 'undefined') return localStorage
        return AsyncStorage
      }),
      partialize: (state) => ({ byTrip: state.byTrip }),
      merge: (persisted, current) => {
        const raw = (persisted as { byTrip?: unknown } | undefined)?.byTrip
        const byTrip: Record<string, TripGamesKitChoice> = {}
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          for (const [tripId, value] of Object.entries(raw as Record<string, unknown>)) {
            const choice = parseChoice(value)
            if (choice) byTrip[tripId] = choice
          }
        }
        return { ...current, byTrip }
      },
    },
  ),
)

export function useTripGamesKitChoice(tripId: string): TripGamesKitChoice {
  return useTripGamesKitStore((state) => state.byTrip[tripId] ?? EMPTY_CHOICE)
}
