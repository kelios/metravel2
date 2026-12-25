import { asQuestUpgradeError, isQuestProtocolEndpoint, questProtocolHeaders, readQuestUpgradeRequirement, QUEST_PROTOCOL_HEADER } from '@/api/questProtocol'

it.each(['/quests/42/', '/quests/by-quest-id/dragon/?lang=pl', '/quest-steps/42/check-answer/', '/quest-progress/', '/quest-progress/17/', '/quest-progress/quest/dragon/', '/quest-progress/guest-handoff/'])('advertises protocol exactly on %s', (path) => {
  expect(isQuestProtocolEndpoint(path)).toBe(true)
  expect(new Headers(questProtocolHeaders(path, { Authorization: 'Token test' })).get(QUEST_PROTOCOL_HEADER)).toBe('2')
})
it.each(['/quests/', '/quests/catalog/', '/quests/by-city/42/', '/quest-steps/42/inaccuracy-reports/', '/user/login/', 'https://other.example/quests/42/', '//other.example/quests/42/', '/quests/by-quest-id/../', '/quests/by-quest-id/%2e%2e/', '/quest-progress/quest/a%2fb/'])('does not advertise on %s', path => {
  expect(isQuestProtocolEndpoint(path)).toBe(false)
  expect(questProtocolHeaders(path, { Test: 'value' })).toEqual({ Test: 'value' })
})
it('uses only exact code and valid minimum protocol; ignores backend detail', () => {
  const data = { code: 'quest_client_upgrade_required', minimum_protocol: 2, detail: 'untrusted text', url: 'https://other.example' }
  expect(asQuestUpgradeError({ status: 426, data })).toMatchObject({ status: 426, data: { code: data.code, minimum_protocol: 2 } })
  expect(readQuestUpgradeRequirement({ status: 426, data: { ...data, minimum_protocol: '2' } })).toBe(null)
  expect(readQuestUpgradeRequirement({ status: 426, data: { code: 'other', minimum_protocol: 2 } })).toBe(null)
  expect(readQuestUpgradeRequirement({ status: 429, data })).toBe(null)
})
