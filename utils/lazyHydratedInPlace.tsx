/**
 * Отложенный экран, который гидрируется на месте (#3370).
 *
 * `React.lazy` на первом рендере всегда бросает промис — даже когда чанк экрана уже исполнен. Граница
 * `Suspense` остаётся негидрированной, и первое же обновление сверху заставляет React отказаться от
 * серверной разметки: статика → запасной вид → экран, а поле, в которое уже печатали, заменяется вместе
 * с фокусом и набранными символами.
 *
 * Загрузчик Expo на web отдаёт у `import()` поле `_result`: сам модуль, если все файлы чанка уже
 * исполнены (их теги `<script>` стоят в HTML роута раньше входного файла —
 * `ROUTE_EAGER_LAZY_SCREENS` в `scripts/lib/granularChunkMerge.js`), иначе промис. Тем же полем
 * expo-router синхронно поднимает модули роутов. Здесь готовый модуль рисуется сразу, без `React.lazy`:
 * гидрация границы проходит с первой попытки. Чанк не готов (переход внутри приложения, сборка без
 * доставки чанка в HTML) — прежний `React.lazy`, выбор делается один раз и не меняется.
 *
 * Серверный рендер всегда идёт через `React.lazy`, хотя модуль там готов всегда (бандл один). Fizz
 * рисует дерево рекурсией в одном стеке; `lazy` на первом рендере бросает промис, и сервер продолжает
 * экран отдельной задачей — с чистого стека. Готовый модуль, нарисованный сразу, ставил первый рендер
 * экрана вместе с первой инициализацией его модулей поверх всего дерева роутера: первый запрос
 * `/assistant` к dev-серверу Metro падал с «Maximum call stack size exceeded» (HTTP 500). Разметка у
 * обоих путей одна, гидрация на месте — дело клиента.
 */

import React, { type ComponentType, type LazyExoticComponent } from 'react'

type ScreenModule<P> = { default: ComponentType<P> }

/** `import()` экрана: у загрузчика Expo промис несёт `_result` — модуль или тот же промис. */
export type MaybeReadyImport<P> = PromiseLike<ScreenModule<P>> & {
  _result?: ScreenModule<P> | PromiseLike<ScreenModule<P>> | null
}

const isReadyModule = <P,>(value: unknown): value is ScreenModule<P> =>
  value != null &&
  typeof value === 'object' &&
  typeof (value as PromiseLike<unknown>).then !== 'function' &&
  (value as ScreenModule<P>).default != null

/** Серверный рендер (SSR dev-сервера и экспорта): в Node нет `window`; на native и в браузере он есть. */
const isServerRender = (): boolean => typeof window === 'undefined'

/**
 * @param load вызов `import()` экрана — в том же выражении, что и флаг фичи (#2738)
 * @param onFirstRender один раз перед первым рендером экрана, в render-фазе: при гидрации серверная
 *   разметка в этот момент ещё цела (в обоих исходах — на месте и с заменой)
 */
export function lazyHydratedInPlace<P extends object>(load: () => MaybeReadyImport<P>, onFirstRender?: () => void, onLoadError?: () => void): ComponentType<P> {
  let Ready: ComponentType<P> | null = null
  let Deferred: LazyExoticComponent<ComponentType<P>> | null = null

  const pick = (): ComponentType<P> => {
    if (Ready) return Ready
    if (Deferred) return Deferred as unknown as ComponentType<P>
    onFirstRender?.()
    const pending = load()
    const result = pending._result
    if (!isServerRender() && isReadyModule<P>(result)) {
      Ready = result.default
      return Ready
    }
    // Native can return the module itself, and web may return a bare thenable.
    // Inspect the synchronous _result above, then normalize once for chaining.
    const normalized = Promise.resolve(pending)
    if (onLoadError) void normalized.catch(() => { onLoadError() })
    Deferred = React.lazy(() => normalized)
    return Deferred as unknown as ComponentType<P>
  }

  function ScreenHydratedInPlace(props: P) {
    const Screen = pick()
    return <Screen {...props} />
  }
  return ScreenHydratedInPlace
}
