import { adventStaticResources } from './advent_static'
import { aiAssistStaticResources } from './ai_assist_static'
import { aiPicksStaticResources } from './ai_picks_static'
import { appStatsStaticResources } from './app_stats_static'
import { authStaticResources } from './auth_static'
import { calendarStaticResources } from './calendar_static'
import { errorsStaticResources } from './errors_static'
import { gameKitResources } from './game_kit'
import { gamesStaticResources } from './games_static'
import { homeStaticResources } from './home_static'
import { legalStaticResources } from './legal_static'
import { navigationStaticResources } from './navigation_static'
import { questRouteStaticResources } from './quest_route_static'
import { questShareStaticResources } from './quest_share_static'
import { seoStaticResources } from './seo_static'
import { sharedStaticResources } from './shared_static'
import { tripsStaticResources } from './trips_static'

export const staticResources = {
  adventStatic: adventStaticResources,
  aiAssistStatic: aiAssistStaticResources,
  aiPicksStatic: aiPicksStaticResources,
  appStatsStatic: appStatsStaticResources,
  authStatic: authStaticResources,
  calendarStatic: calendarStaticResources,
  errorsStatic: errorsStaticResources,
  gameKitStatic: gameKitResources,
  gamesStatic: gamesStaticResources,
  homeStatic: homeStaticResources,
  legalStatic: legalStaticResources,
  navigationStatic: navigationStaticResources,
  questRouteStatic: questRouteStaticResources,
  questShareStatic: questShareStaticResources,
  seoStatic: seoStaticResources,
  sharedStatic: sharedStaticResources,
  tripsStatic: tripsStaticResources,
} as const
