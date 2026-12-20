// The patch has no static Leaflet import and is applied on every load, so it rides in
// this async chunk instead of being its own release file and request.
import { applyLeafletFix } from '@/utils/leafletFix'

type LeafletRuntime = typeof import('leaflet')
type ReactLeafletRuntime = typeof import('react-leaflet')
export type ReactLeafletCoreRuntime = typeof import('@react-leaflet/core')

export async function loadLeafletRuntime(): Promise<{
  L: LeafletRuntime
  RL: ReactLeafletRuntime
  /** #2059: контекст react-leaflet для слоёв-контейнеров (группа кластеров). */
  RLCore?: ReactLeafletCoreRuntime
}> {
  // #765: leaflet/react-leaflet/markercluster импортируются sync ТОЛЬКО внутри
  // leafletVendor — единый async-чанк вместо хойста вендора в eager __common.
  // #2324: движок отдаётся только после применения leaflet.css — иначе первый
  // кадр карты рисует тайлы/SVG в обычном потоке, и приход CSS даёт layout shift.
  // Ожидание идёт параллельно с JS-чанком и никогда не роняет загрузку движка.
  const [vendorModule] = await Promise.all([
    import('@/utils/leafletVendor'),
    Promise.resolve(import('@/utils/ensureLeafletCss'))
      .then((m) => m.whenLeafletCssReady())
      .catch(() => undefined),
  ])

  const { leafletModule, reactLeafletModule, reactLeafletCoreModule } = vendorModule
  const L = ((leafletModule as any).default ?? leafletModule) as LeafletRuntime
  const RL = ((reactLeafletModule as any).default ?? reactLeafletModule) as ReactLeafletRuntime

  try {
    applyLeafletFix(L)
  } catch {
    // noop
  }

  // Пакет — чистый ESM: именованные экспорты лежат прямо в пространстве имён.
  const RLCore: ReactLeafletCoreRuntime | undefined = reactLeafletCoreModule

  return { L, RL, RLCore }
}
