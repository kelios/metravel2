'use strict'

// Числовые id модулей Metro раздаются в порядке первого запроса. Expo
// экспортирует клиент и серверный render-бандл одновременно (`Promise.all` в
// @expo/cli exportStaticAsync), а штатная фабрика держит один счётчик на оба:
// id клиента зависели от того, чей сериализатор успел первым. С холодным
// кэшем первым был сервер, с тёплым — уже клиент, и один и тот же sha давал
// другие чанки (#2982). Свой счётчик у клиента каждой платформы делает его id
// функцией своего графа: клиент нумерует модули отсортированными путями
// (createGranularChunkingStrategy). Все серверные бандлы — render, loaders,
// middleware и любые другие окружения — по-прежнему делят один счётчик, как в
// штатной фабрике: они могут исполняться в одном рантайме с общим реестром
// модулей, и id там обязаны быть уникальны.
function createScopedNumericModuleIdFactory() {
  const scopes = new Map()
  const evidenceObservers = new Map()
  const allocate = (modulePath, context) => {
    const environment = context?.environment ?? 'client'
    const scope = environment === 'client' ? `client\0${context?.platform ?? ''}` : 'server'
    let ids = scopes.get(scope)
    if (!ids) {
      ids = new Map()
      scopes.set(scope, ids)
    }
    let id = ids.get(modulePath)
    if (typeof id !== 'number') {
      id = ids.size
      ids.set(modulePath, id)
      // Evidence-only observers cannot modify allocation or fail a build.
      const observer = evidenceObservers.get(scope)
      if (observer) {
        try { observer() } catch { /* diagnostic capture only */ }
      }
    }
    return id
  }
  // The actual Expo serializer forwards this only from its own scoped
  // allocator. A baseline recorder must cover the ENTIRE current web scope,
  // including assignments before the final factory-emission call.
  allocate.unstable_sealWebIdEvidence = (context, recorded, onLateAllocation) => {
    if (context?.platform !== 'web' || context?.environment !== 'client'
        || !(recorded instanceof Map) || typeof onLateAllocation !== 'function') return null
    const scope = 'client\0web'
    const ids = scopes.get(scope)
    if (!ids || ids.size !== recorded.size || [...ids].some(([file, id]) => recorded.get(file) !== id)) return null
    if (evidenceObservers.has(scope)) return null
    evidenceObservers.set(scope, onLateAllocation)
    return new Map(ids)
  }
  return allocate
}

module.exports = { createScopedNumericModuleIdFactory }
