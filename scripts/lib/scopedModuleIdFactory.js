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
  const stableScopes = new Map()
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
      // Once primed, a late unknown path must fail this dry experiment:
      // falling back at this point would mix two numeric registries.
      if (stableScopes.has(scope)) throw new Error('Stable numeric ID replay discovered an undeclared allocation')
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
  allocate.unstable_primeWebIds = (context, paths, root) => {
    if (context?.platform !== 'web' || context?.environment !== 'client') return null
    const { mode } = require('./granularNumericReleasePolicy').resolveNumericReplayMode(root)
    if (mode === 'legacy') return null
    const scope = 'client\0web'
    if (stableScopes.has(scope) || evidenceObservers.has(scope)) throw new Error('Stable numeric ID scope already sealed or primed')
    // No caller-supplied rows: the fixed canonical loader owns provenance.
    const reference = require('./granularPackingReplayReceipt').loadStableNumericReplay(root)
    if (!reference) {
      if (mode === 'stable') throw new Error('Required stable numeric reference unavailable')
      return null
    }
    const plan = require('./granularStableNumericPlan').prepareStableNumericPlan(
      paths, reference.rows, reference.roots, scopes.get(scope) ?? new Map())
    if (!plan) {
      if (mode === 'stable') throw new Error('Required stable numeric allocation plan unavailable')
      console.warn('[granular-chunks] stable numeric ID plan unavailable before allocation')
      return null
    }
    const assignments = new Map(plan.assignments)
    // All checks above were read-only. Commit the entire map in one turn.
    scopes.set(scope, assignments)
    stableScopes.set(scope, { ...plan, referenceSha256: reference.referenceSha256,
      referenceSource: reference.referenceSource, baselineSize: reference.rows.length })
    console.info(mode === 'stable' ? '[granular-chunks] release stable numeric ID scope primed' : '[granular-chunks] dry stable numeric ID scope primed')
    return new Map(assignments)
  }
  allocate.unstable_getWebIdReplayEvidence = (context, recorded) => {
    if (context?.platform !== 'web' || context?.environment !== 'client') return null
    const scope = 'client\0web'
    const state = stableScopes.get(scope)
    if (!state) return null
    const ids = scopes.get(scope)
    if (!(recorded instanceof Map) || ids.size !== recorded.size || [...ids].some(([file,id]) => recorded.get(file) !== id)) {
      throw new Error('Stable numeric ID replay scope proof differs')
    }
    return { referenceSha256: state.referenceSha256, referenceSource: state.referenceSource,
      baselineSize: state.baselineSize, ledgerRows: state.ledgerRows, tombstones: state.tombstones, appendedCount: state.appendedCount }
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
