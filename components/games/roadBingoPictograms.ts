import type { RoadBingoSymbol } from './roadBingo'

/** Bundled 24px line drawings: same artwork in the playable board and the printable sheet. */
export const BINGO_PICTOGRAM: Record<RoadBingoSymbol, string> = {
  tree: 'M12 2 6 9h3l-5 5h4l-3 5h14l-3-5h4l-5-5h3L12 2Zm0 17v3',
  cloud: 'M6 17a4 4 0 1 1 0-8 6 6 0 0 1 11-2 5 5 0 0 1 0 10H6Z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-6v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2',
  truck: 'M2 6h13v11H2Zm13 4h4l3 4v3h-7M6 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm13 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  home: 'm2 11 10-8 10 8M5 9v12h14V9m-9 12v-6h4v6',
  flag: 'M5 22V3m0 1c6-4 9 4 15 0v11c-6 4-9-4-15 0',
  wind: 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 4-1 8m1-12 1-7m1 10 6 3M10 13l-6 4',
  bridge: 'M2 18h20M2 9v11m20-11v11M2 9c5 9 15 9 20 0M6 14v4m4-2v2m4-2v2m4-4v4',
  train: 'M5 16V6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3Zm0-5h14M8 19l-2 3m10-3 2 3m-9-7h.01m6 0h.01',
  bird: 'M2 12c4-5 7-3 10 1 3-4 6-6 10-1m-15 6c2-3 4-2 5 0 1-2 3-3 5 0',
  water: 'M12 2c2 4 7 9 7 13a7 7 0 0 1-14 0c0-4 5-9 7-13Z',
  cow: 'M7 8c-3 0-4-3-4-5l5 3m9 2c3 0 4-3 4-5l-5 3M7 8h10l2 5-2 7H7l-2-7 2-5Zm1 7h8v5H8Zm2-4h.01m4 0h.01',
  tractor: 'M6 12a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm13 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM9 13h7v3m-7 1h7M5 12V5h7v8m5 0V9',
  sign: 'M12 21v-6m0 0h6l4-4-4-4H3v8h9Zm0-8V3',
  bicycle: 'M6 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm12 0a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM6 16l4-7 3 7H6m7 0 3-7-2-3h4m-9 3H7',
  tower: 'M7 22h10M8 22l1-15h6l1 15M7 7l5-5 5 5H7Zm4 15v-5h2v5m-2-10h2',
}
