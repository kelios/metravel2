'use strict'

// Jest Circus's event handler collection is realm-global in the pinned
// runner. A handler rejects focus at registration (including imported
// @jest/globals aliases, .concurrent.only, .only.each and singleton suites),
// and again at run_start. Do not monkeypatch the Jest globals: aliases can
// retain an original focused function. If the runner changes and the actual
// handler collection cannot be verified, mandatory validation fails closed.
function installRelatedFocusGuard({ realm = globalThis } = {}) {
  const symbol = realm['jest-symbol-do-not-touch'] || realm.Symbol
  const handlers = symbol && realm[symbol.for('EVENT_HANDLERS')]
  if (!Array.isArray(handlers) || handlers.length === 0) {
    throw new Error('mandatory related: Jest focus guard could not access the actual Circus event handlers')
  }
  const handler = (event, state) => {
    if (!event || !['start_describe_definition', 'add_test', 'run_start'].includes(event.name)) return
    if (event.mode === 'only' || (event.name === 'run_start' && state?.hasFocusedTests)) {
      throw new Error('mandatory related: focused Jest registration (.only/fit/fdescribe) is forbidden')
    }
  }
  handlers.push(handler)
  if (realm[symbol.for('EVENT_HANDLERS')] !== handlers || !handlers.includes(handler)) {
    throw new Error('mandatory related: Jest focus guard was not installed')
  }
  return handler
}

module.exports = { installRelatedFocusGuard }
