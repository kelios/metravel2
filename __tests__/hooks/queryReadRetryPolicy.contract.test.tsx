import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { readRetryOnce, readRetryTwice, stravaReadRetryOnce } from '@/utils/queryRetryPolicy'

// 52 direct canonical read overrides plus one legacy gear branch retain the
// bounded read policy. The two private trip-chat reads and scoped gear branch
// explicitly refuse replay under a retired owner. #4743 adds the fenced
// own-peer achievements read; #4807 replaces Telegram read retries with
// explicit owner/session no-replay, tested separately below.
const owners: Array<[string, number]> = [
  ['app/(tabs)/user/[id].tsx', 3],
  ['components/auth/TermsReacceptGate.tsx', 1],
  ['components/travel/RelatedTravelActionStack.tsx', 1],
  ['hooks/map/useMapPlaceSources.ts', 1],
  ['hooks/useAchievementsApi.ts', 9],
  ['hooks/useAuthorEngagementDetails.ts', 1],
  ['hooks/useContactRequestsApi.ts', 1],
  ['hooks/useGamification.ts', 6],
  ['hooks/useParticipantRating.ts', 1],
  ['hooks/usePlannedTripsApi.ts', 6],
  ['hooks/usePrivacySettings.ts', 1],
  ['hooks/usePublicTripsApi.ts', 5],
  ['hooks/useQuestCityWalk.ts', 1],
  ['hooks/useQuestForLocation.ts', 1],
  ['hooks/useSecurityJournal.ts', 1],
  ['hooks/useStravaIntegration.ts', 3],
  ['hooks/useSubscription.ts', 1],
  ['hooks/useSubscriptionsData.ts', 2],
  ['hooks/useTravelDetails.ts', 1],
  ['hooks/useTravelsForQuest.ts', 1],
  ['hooks/useTripGearApi.ts', 1],
  ['hooks/useTripTelegramGroupApi.ts', 1],
  ['hooks/useUserProfile.ts', 1],
  ['hooks/useUserProfileCached.ts', 1],
  ['hooks/useUserSafety.ts', 2],
]
const policies = { readRetryOnce, readRetryTwice, stravaReadRetryOnce }
type PolicyName = keyof typeof policies
const gearFile = 'hooks/useTripGearApi.ts'
type WiredOption = { file: string; ordinal: number; policy: PolicyName; branch: 'direct' | 'legacy-gear' }

function isLegacyGearBranch(node: ts.Expression): node is ts.ConditionalExpression {
  return ts.isConditionalExpression(node)
    && ts.isBinaryExpression(node.condition)
    && ts.isIdentifier(node.condition.left) && node.condition.left.text === 'scope'
    && node.condition.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
    && ts.isIdentifier(node.condition.right) && node.condition.right.text === 'undefined'
    && node.whenFalse.kind === ts.SyntaxKind.FalseKeyword
}

function readBindings(file: string): WiredOption[] {
  const tree = ts.createSourceFile(file,
    fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8'), ts.ScriptTarget.Latest, true)
  const imports = new Map<string, PolicyName>()
  for (const statement of tree.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)
      || statement.moduleSpecifier.text !== '@/utils/queryRetryPolicy') continue
    const names = statement.importClause?.namedBindings
    if (!names || !ts.isNamedImports(names)) continue
    for (const entry of names.elements) {
      const imported = (entry.propertyName ?? entry.name).text
      if (imported in policies) imports.set(entry.name.text, imported as PolicyName)
    }
  }
  const result: WiredOption[] = []
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText(tree) === 'retry') {
      const initializer = node.initializer
      const conditionalGear = file === gearFile && isLegacyGearBranch(initializer)
        && ts.isObjectLiteralExpression(node.parent) && ts.isCallExpression(node.parent.parent)
        && node.parent.parent.expression.getText(tree) === 'useQuery'
      const binding = conditionalGear ? initializer.whenTrue : initializer
      if (ts.isIdentifier(binding) && imports.has(binding.text)) {
        result.push({ file, ordinal: result.length + 1, policy: imports.get(binding.text)!,
          branch: conditionalGear ? 'legacy-gear' : 'direct' })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return result
}

// Pin the named query additions/retirements, not just the aggregate count.
function namedRead(file: string, name: string) {
  const tree = ts.createSourceFile(file,
    fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8'), ts.ScriptTarget.Latest, true)
  const owner = tree.statements.find((node): node is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(node) && node.name?.text === name)
  if (!owner) throw new Error(`Missing named read ${file}:${name}`)
  const queries: ts.ObjectLiteralExpression[] = []
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText(tree) === 'useQuery'
      && node.arguments.length === 1 && ts.isObjectLiteralExpression(node.arguments[0])) queries.push(node.arguments[0])
    ts.forEachChild(node, visit)
  }
  visit(owner)
  expect(queries).toHaveLength(1)
  const query = queries[0]
  const retry = query.properties.find((node): node is ts.PropertyAssignment =>
    ts.isPropertyAssignment(node) && node.name.getText(tree) === 'retry')
  if (!retry) throw new Error(`Missing retry declaration ${file}:${name}`)
  return { query: query.getText(tree), retry: retry.initializer }
}

const wired = owners.flatMap(([file]) => readBindings(file))

it('keeps all 52 direct and one legacy gear read wired to their canonical imports and old maxima', () => {
  expect(wired).toHaveLength(53)
  expect(wired.filter(entry => entry.branch === 'direct')).toHaveLength(52)
  expect(wired.filter(entry => entry.branch === 'legacy-gear')).toEqual([
    { file: gearFile, ordinal: 1, policy: 'readRetryTwice', branch: 'legacy-gear' },
  ])
  for (const [file, count] of owners) {
    const entries = wired.filter((entry) => entry.file === file)
    expect(entries).toHaveLength(count)
    const expected = file === 'hooks/useStravaIntegration.ts' ? 'stravaReadRetryOnce'
      : ['components/auth/TermsReacceptGate.tsx', 'components/travel/RelatedTravelActionStack.tsx',
        'hooks/map/useMapPlaceSources.ts', 'hooks/useQuestCityWalk.ts'].includes(file)
        ? 'readRetryOnce' : 'readRetryTwice'
    expect(entries.every((entry) => entry.policy === expected)).toBe(true)
  }
})

it('pins the #4743 own-peer read to its bounded policy and retired-owner authority', () => {
  const file = 'hooks/useAchievementsApi.ts'
  const { query, retry } = namedRead(file, 'useOwnPeerAchievements')
  expect(ts.isIdentifier(retry) && retry.text).toBe('readRetryTwice')
  expect(query).toContain('authority.key(queryKeys.achievementsUser(authority.owner, authority.owner, locale))')
  expect(query).toContain('authority.run(scope => fetchOwnPeerAchievements(locale, scope), { signal })')
  expect(query).toContain('authority.valid && !authority.denied && enabled')
})

it('pins #4807 owner/session Telegram read to explicit no-replay, not a lost canonical import', async () => {
  const file = 'hooks/useTelegramLinkApi.ts'
  expect(readBindings(file)).toEqual([])
  const { query, retry } = namedRead(file, 'useMyTelegramLink')
  expect(retry.kind).toBe(ts.SyntaxKind.FalseKeyword)
  expect(query).toContain('telegramLinkSessionQueryKey(owner, sessionKey, authorityRevision)')
  expect(query).toContain('captureSettingsOwnerScope(owner,')
  expect(query).toContain('getCatalogMatchScopeKey() === sessionKey && currentRevision() && !signal.aborted')
  expect(query.match(/scope\.beforeFetch\(\)/g)).toHaveLength(2)
  expect(query).toContain('fetchMyTelegramLink(scope)')
  // Use the actual binding above. Even otherwise recoverable transport errors
  // must not automatically repeat this private owner-scoped read.
  const retryValue = retry.kind !== ts.SyntaxKind.FalseKeyword
  jest.useFakeTimers()
  try {
    for (const error of [new TypeError('Failed to fetch'),
      Object.assign(new Error('Upstream timeout'), { status: 502 }),
      Object.assign(new Error('Upstream timeout'), { status: 503 })]) {
      const client = new QueryClient()
      const queryFn = jest.fn(async () => { throw error })
      const observer = new QueryObserver(client, {
        queryKey: ['owner-scoped-telegram-retry'], queryFn, retry: retryValue,
      })
      const unsubscribe = observer.subscribe(() => undefined)
      try {
        await jest.advanceTimersByTimeAsync(4000)
        expect(queryFn).toHaveBeenCalledTimes(1)
        expect(observer.getCurrentResult().isError).toBe(true)
        expect(observer.getCurrentResult().error).toBe(error)
      } finally {
        unsubscribe()
        observer.destroy()
        client.clear()
      }
    }
  } finally { jest.useRealTimers() }
})

// Real observer/scheduler, using the binding found in each actual source option.
// No mocked useQuery and no test-wide retry:false default.
describe.each(wired)('$file read override $ordinal ($policy)', ({ policy }) => {
  beforeEach(() => { jest.useFakeTimers() })
  afterEach(() => { jest.useRealTimers() })

  async function failedCalls(error: Error) {
    const client = new QueryClient()
    const queryFn = jest.fn(async () => { throw error })
    const observer = new QueryObserver(client, {
      queryKey: ['wired-retry', policy], queryFn, retry: policies[policy],
    })
    const unsubscribe = observer.subscribe(() => undefined)
    try {
      await jest.advanceTimersByTimeAsync(0)
      expect(queryFn).toHaveBeenCalledTimes(1)
      // Default retry delays are 1000ms then 2000ms; old maximum is two.
      await jest.advanceTimersByTimeAsync(4000)
      expect(observer.getCurrentResult().isError).toBe(true)
      expect(observer.getCurrentResult().error).toBe(error)
      return queryFn.mock.calls.length
    } finally {
      unsubscribe()
      observer.destroy()
      client.clear()
    }
  }

  it('does not repeat named timeouts in any locale or structured 504/4xx', async () => {
    for (const text of ['Превышено время ожидания', 'Перавышаны час чакання',
      'Перевищено час очікування', 'Przekroczono limit czasu', 'Request timed out']) {
      expect(await failedCalls(Object.assign(new Error(text), { name: 'TimeoutError' }))).toBe(1)
    }
    for (const status of [400, 401, 403, 408, 429, 504]) {
      expect(await failedCalls(Object.assign(new Error('Network request failed'), { status }))).toBe(1)
    }
    expect(await failedCalls(Object.assign(new Error('Network request failed'), { name: 'AbortError' }))).toBe(1)
    expect(await failedCalls(new Error('HTTP 503; localized failure'))).toBe(1)
  })

  it('keeps the old connection/502/503 maximum, including Strava 503 exclusion', async () => {
    const maximum = policy === 'readRetryTwice' ? 3 : 2
    expect(await failedCalls(new TypeError('Failed to fetch'))).toBe(maximum)
    expect(await failedCalls(Object.assign(new Error('Upstream timeout'), { status: 502 }))).toBe(maximum)
    expect(await failedCalls(Object.assign(new Error('Upstream timeout'), { status: 503 })))
      .toBe(policy === 'stravaReadRetryOnce' ? 1 : maximum)
  })
})


it('requires exactly two explicit no-replay owner-scoped trip chat query bindings', () => {
  const file='hooks/useTripChatApi.ts'
  const tree=ts.createSourceFile(file,fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8'),ts.ScriptTarget.Latest,true)
  const queries: string[]=[]
  const visit=(node:ts.Node)=>{
    if (ts.isCallExpression(node) && node.expression.getText(tree)==='useQuery') queries.push(node.getText(tree))
    ts.forEachChild(node,visit)
  }
  visit(tree)
  expect(queries).toHaveLength(2)
  for(const query of queries) {
    expect(query).toContain('retry: false')
    expect(query).toContain('requireScope(viewLease, signal)')
    expect(query).toContain('expectedOwner: scope.owner')
  }
})

it('disables automatic replay for both unavailable and active owner-scoped gear, retaining legacy retry', async () => {
  const tree = ts.createSourceFile(gearFile,
    fs.readFileSync(path.resolve(__dirname, '../..', gearFile), 'utf8'), ts.ScriptTarget.Latest, true)
  const queries: ts.ObjectLiteralExpression[] = []
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText(tree) === 'useQuery'
      && node.arguments.length === 1 && ts.isObjectLiteralExpression(node.arguments[0])) {
      queries.push(node.arguments[0])
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  expect(queries).toHaveLength(1)
  const assignment = queries[0].properties.find((node): node is ts.PropertyAssignment =>
    ts.isPropertyAssignment(node) && node.name.getText(tree) === 'retry')
  expect(assignment).toBeDefined()
  if (!assignment || !isLegacyGearBranch(assignment.initializer)) throw new Error('Missing exact legacy/scoped gear retry branch')
  expect(assignment.initializer.whenTrue.getText(tree)).toBe('readRetryTwice')
  const query = queries[0].getText(tree)
  expect(query).toContain('scope === null')
  expect(query).toContain("name: 'AbortError'")
  expect(query).toContain('scope === undefined || Boolean(scope?.isCurrent())')
  expect(query.match(/scope\.beforeFetch\(\)/g)).toHaveLength(2)
  expect(query).toContain('fetchTripGear(tripId as number | string, scope, signal)')

  // Real scheduler: a scoped branch must not repeat even otherwise retryable
  // transport failures. The canonical legacy branch is exercised above.
  jest.useFakeTimers()
  try {
    for (const error of [new TypeError('Failed to fetch'),
      Object.assign(new Error('Upstream timeout'), { status: 502 }),
      Object.assign(new Error('Upstream timeout'), { status: 503 })]) {
      const client = new QueryClient()
      const queryFn = jest.fn(async () => { throw error })
      const observer = new QueryObserver(client, {
        queryKey: ['owner-scoped-gear-retry'], queryFn, retry: false,
      })
      const unsubscribe = observer.subscribe(() => undefined)
      try {
        await jest.advanceTimersByTimeAsync(4000)
        expect(queryFn).toHaveBeenCalledTimes(1)
        expect(observer.getCurrentResult().isError).toBe(true)
        expect(observer.getCurrentResult().error).toBe(error)
      } finally {
        unsubscribe()
        observer.destroy()
        client.clear()
      }
    }
  } finally { jest.useRealTimers() }
})
