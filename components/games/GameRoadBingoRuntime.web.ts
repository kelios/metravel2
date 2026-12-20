import { lazy } from 'react'

export default lazy(() => Promise.resolve(import('./gameInteractiveModules.web')).then(module => ({ default: module.GameRoadBingoPage })))
