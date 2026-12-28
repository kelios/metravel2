import { QuestCooldownController, QuestCooldownRegistry } from '@/components/quests/questCooldownRegistry'

describe('QuestCooldownRegistry', () => {
  it('preserves the ladder and deadline across adjacent remount/return, capped at 15s', () => {
    let now = 100
    const registry = new QuestCooldownRegistry(() => now)
    const scope = registry.get('auth-1', 'owner-a', 'quest-a')
    for (const delay of [3000, 5000, 8000, 12000, 15000, 15000]) {
      expect(scope.reject('step-a')).toBe(now + delay)
      expect(registry.get('auth-1', 'owner-a', 'quest-a')).toBe(scope)
      expect(scope.until('step-b')).toBe(0)
      expect(scope.until('step-a')).toBe(now + delay)
      now += delay
    }
    scope.clear()
    expect(scope.reject('step-a')).toBe(now + 3000)
  })
  it('isolates same step IDs in nonnumeric quests, owner switch and auth session replacement', () => {
    const registry = new QuestCooldownRegistry(() => 100)
    const old = registry.get('auth-1', 'owner-a', 'quest-alpha')
    old.reject('same-step')
    expect(registry.get('auth-1', 'owner-a', 'quest-beta').until('same-step')).toBe(0)
    expect(registry.get('auth-1', 'owner-b', 'quest-alpha').until('same-step')).toBe(0)
    expect(registry.get('auth-2', 'owner-a', 'quest-alpha').until('same-step')).toBe(0)
    expect(old.until('same-step')).toBe(0)
  })
  it('bounds expired entries without evicting active deadlines', () => {
    let now = 100
    const scope = new QuestCooldownController(() => now)
    for (let i = 0; i < 128; i++) scope.reject(`step-${i}`)
    expect(scope.size).toBe(128)
    const overflow = scope.reject('another')
    expect(overflow).toBe(now + 15000)
    expect(scope.size).toBe(128)
    expect(scope.until('step-0')).toBe(overflow)
    now += 30 * 60 * 1000 + 1
    expect(scope.size).toBe(0)
    expect(scope.reject('step-0')).toBe(now + 3000)
  })
  it('does not evict an idle mounted controller before its first wrong answer and supports idempotent release', () => {
    let now = 100
    const registry = new QuestCooldownRegistry(() => now)
    const mounted = registry.get('auth-1', 'owner-a', 'quest-a')
    const release = mounted.retain()
    now += 60 * 60 * 1000
    registry.get('auth-1', 'owner-a', 'quest-b')
    expect(mounted.reject('answer')).toBe(now + 3000)
    expect(registry.get('auth-1', 'owner-a', 'quest-a')).toBe(mounted)
    release()
    release()
    now += 60 * 60 * 1000
    registry.get('auth-1', 'owner-a', 'quest-c')
    expect(registry.get('auth-1', 'owner-a', 'quest-a')).not.toBe(mounted)
  })
  it('preserves 64 live controllers and bounds the 65th to its mounted route', () => {
    const registry = new QuestCooldownRegistry(() => 100)
    const mounted = Array.from({ length: 64 }, (_, i) => registry.get('auth-1', 'owner-a', `quest-${i}`))
    const release = mounted.map((controller) => controller.retain())
    const overflow = registry.get('auth-1', 'owner-a', 'quest-64')
    expect(overflow.reject('step')).toBe(3100)
    expect(registry.get('auth-1', 'owner-a', 'quest-64')).not.toBe(overflow)
    mounted.forEach((controller, i) => expect(registry.get('auth-1', 'owner-a', `quest-${i}`)).toBe(controller))
    release.forEach((dispose) => dispose())
  })
})

it('a speculative generation candidate cannot clear or publish over the committed owner', () => {
  const registry = new QuestCooldownRegistry(() => 100)
  const a = registry.get('auth-1', 'owner-a', 'q')
  a.reject('step')
  const b = registry.candidate('auth-2', 'owner-b', 'q')
  expect(a.until('step')).toBe(3100)
  expect(registry.candidate('auth-1', 'owner-a', 'q')).toBe(a)
  expect(registry.get('auth-2', 'owner-b', 'q', b)).toBe(b)
  expect(a.until('step')).toBe(0)
})
