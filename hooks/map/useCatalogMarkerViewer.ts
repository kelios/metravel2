import { getAuthSessionGeneration, useAuthStore, type AuthStore } from '@/stores/authStore'
import { getSessionWriteMark } from '@/utils/authTokenStore'

type MarkerViewer = Pick<AuthStore, 'isAuthenticated' | 'userId'>

export const catalogMarkerViewerKey = (state: MarkerViewer = useAuthStore.getState()): string =>
  state.isAuthenticated ? `account:${state.userId ?? 'pending'}:${getAuthSessionGeneration()}:${getSessionWriteMark()}` : 'guest'

export const useCatalogMarkerViewer = () => useAuthStore(catalogMarkerViewerKey)
