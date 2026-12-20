import { manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'

/** Занятия первого выпуска из манифеста: викторина, колода, задания маршрута, книжка-раскраска. */
export const manifestGames = manifestToGameActivities({
  revision: 'test',
  coloringIndexUrl: '/coloring.json',
  quizzes: [{ id: 'belarus', dataUrl: '/belarus.json', meta: {} }, { id: 'poland', dataUrl: '/poland.json', meta: {} }],
  decks: [{ id: 'kids', dataUrl: '/kids.json', pdfUrl: '/kids.pdf', meta: {} }],
  routeTasks: [{ id: 'nesvizh-mir', travelId: 201, travelSlug: 'nesvizh-i-mir', title: 'Несвиж и Мир', locale: 'ru', dataUrl: '/route.json' }],
  collections: [{ id: 'belarus-poland-01', title: 'Раскраска в дорогу', pdfUrl: '/book.pdf', sheetCount: 9 }],
})

const base = manifestGames.find(activity => activity.kind === 'quiz') as GameActivity

/** Занятие каталога API поверх викторины первого выпуска. */
export const apiGame = (id: string, patch: Partial<GameActivity> = {}): GameActivity => ({
  ...base, id, legacyId: '', origin: 'api', title: id, ...patch,
})
