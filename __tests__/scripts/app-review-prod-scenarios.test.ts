const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { validateSteps, runnerSourceHash, applyFixtures, fixtureNames } = require('../../tools/ios-device-uitests/run')
const { validateReadiness } = require('../../scripts/native-recording-readiness')
const { makeTempDir } = require('./cli-test-utils')

// Tracked production scenarios for the App Review 1.0.6 video (#3544). They are the
// scripts the physical-device rehearsal runs; this suite checks their static contract
// (schema, business assertions, no secrets) and that the readiness gate accepts them
// once a passing rehearsal report exists. It does not prove any device run.
const ROOT = path.resolve(__dirname, '../..')
const PROD = path.join(ROOT, 'tools/ios-device-uitests/scenarios/app-review/prod')
const catalog = require('../../.codex/skills/metravel-app-review-evidence/scenes.json').scenes
const GUEST_SCENES = ['launch-cold', 'telemetry-consent-first-launch', 'guest-privacy-settings', 'guest-browse', 'eula-before-auth', 'no-cookie-ui']
const files = fs.readdirSync(PROD).filter((file) => file.endsWith('.json')).sort()
const load = (file: string) => JSON.parse(fs.readFileSync(path.join(PROD, file), 'utf8'))

describe('tracked production App Review scenarios', () => {
  it('covers every guest scene of the 1.0.6 plans', () => {
    for (const scene of GUEST_SCENES) expect(files).toContain(`${scene}.json`)
  })

  it.each(files)('%s is a valid assertion-bearing physical scenario bound to its catalog scene', (file: string) => {
    const scenario = load(file)
    const scene = file.replace(/\.json$/, '')
    if (scenario.completeReviewSegments?.length) {
      // Segment scenario (#3544 selective re-shoot): exactly one catalog segment, no parent scene claimed.
      const segments = catalog.flatMap((item: { id: string; requiredSegments?: string[] }) => (item.requiredSegments || []).map((segment) => `${item.id}/${segment}`))
      expect(scenario.completeReviewSegments).toHaveLength(1)
      expect(segments).toContain(scenario.completeReviewSegments[0])
      expect(scenario).toMatchObject({ id: `app-review-prod-${scene}`, layer: 'physical-ios', completeReviewScenes: [] })
    } else {
      expect(catalog.map((item: { id: string }) => item.id)).toContain(scene)
      expect(scenario).toMatchObject({ id: `app-review-prod-${scene}`, layer: 'physical-ios', completeReviewScenes: [scene], completeReviewSegments: [] })
    }
    expect(() => validateSteps(scenario.steps, false)).not.toThrow()
    expect(scenario.steps.some((step: { op: string }) => step.op === 'assert')).toBe(true)
    // Bounded condition waits only; final step must be a state assertion, not a bare tap.
    expect(['assert', 'waitUntil']).toContain(scenario.steps[scenario.steps.length - 1].op)
    for (const field of ['purpose', 'preconditions', 'cleanup', 'uncovered']) expect(scenario[field]?.length).toBeGreaterThan(0)
  })

  it.each(files)('%s carries no credentials, typed input or private-input operations', (file: string) => {
    const raw = fs.readFileSync(path.join(PROD, file), 'utf8')
    const ops = load(file).steps.map((step: { op: string }) => step.op)
    for (const forbidden of ['type', 'typePlaceholder', 'clear', 'secretClipboard', 'clearSecretClipboard', 'longPressPlaceholder']) expect(ops).not.toContain(forbidden)
    expect(raw).not.toMatch(/password\s*["']?\s*:/i)
    expect(raw).not.toMatch(/[A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/)
    // Device UDIDs: current 8-16 form and the legacy 40-hex form, any case.
    expect(raw).not.toMatch(/[A-F0-9]{8}-[A-F0-9]{16}|\b[A-F0-9]{40}\b/i)
  })

  it('ugc scenarios bind fixture ids through placeholders, not hardcoded ids', () => {
    const expected: Record<string, string[]> = {
      'ugc-flag-place-comment.json': ['FIXTURE_COMMENT_ID', 'FIXTURE_PLACE_ID'],
      'ugc-flag-trip.json': ['FIXTURE_TRIP_ID'],
    };
    for (const [file, names] of Object.entries(expected)) {
      const steps = load(file).steps;
      expect([...fixtureNames(steps)].sort()).toEqual(names);
      const resolved = applyFixtures(steps, { FIXTURE_COMMENT_ID: '7', FIXTURE_PLACE_ID: '356', FIXTURE_TRIP_ID: '120' });
      expect(JSON.stringify(resolved)).not.toContain('${');
      expect(() => validateSteps(resolved, false)).not.toThrow();
      expect(() => applyFixtures(steps, {})).toThrow('not provided');
      const ids = steps.map((step: { id?: string }) => step.id || '').join('\n');
      expect(ids).not.toMatch(/(?:comment|safety|delete|card|detail|slot|discussion)-\d+/);
    }
  });

  it('launch-cold is layout independent and guest-browse stays declared iPhone-only', () => {
    const cold = load('launch-cold.json');
    expect(cold.device).toMatch(/iPad/);
    expect(cold.steps.some((step: { id?: string; op: string }) => step.op === 'tapId' && step.id === 'footer-item-home')).toBe(true);
    expect(cold.steps.some((step: { id?: string; op: string }) => step.id === 'travel-row-0' && step.op === 'tapId')).toBe(false);
    expect(load('guest-browse.json').device).toBe('iPhone');
  });

  it('first-launch scene dismisses onboarding after the answer, before the cold restart', () => {
    const steps = load('telemetry-consent-first-launch.json').steps;
    const accept = steps.findIndex((step: { id?: string; op: string }) => step.op === 'tapId' && step.id === 'app-telemetry-consent-accept');
    const { sharedGenerated1: shared } = require('../../i18n/locales/ru/generated/shared_01')
    const skipLabel = shared['components.onboarding.OnboardingScreen.propustit_onbording_fe00491b']
    const skip = steps.findIndex((step: { text?: string; op: string }) => step.op === 'tapText' && step.text === skipLabel);
    const restart = steps.findIndex((step: { op: string }) => step.op === 'terminate');
    expect(accept).toBeGreaterThan(0);
    expect(skip).toBeGreaterThan(accept);
    expect(skip).toBeLessThan(restart);
  });

  it('long wrapped text is matched with exists (>=1) in the Swift runner; id stays exactly one', () => {
    const swift = fs.readFileSync(path.join(ROOT, 'tools/ios-device-uitests/MetravelDeviceUITests/RunScriptTests.swift'), 'utf8');
    expect(swift).toContain('case "exists": return step["text"] != nil ? count >= 1 : count == 1');
    expect(swift).toContain('step["text"] != nil ? (count >= 1 && matches.allElementsBoundByIndex.contains { $0.isHittable })');
    expect(swift).toContain('case "count": return count == (step["count"] as? Int)');
  });

  it('first-launch scene proves all consent options, policy round trip and a kept answer', () => {
    const steps = load('telemetry-consent-first-launch.json').steps
    const ids = steps.map((step: { id?: string }) => step.id)
    for (const id of ['app-telemetry-consent-accept', 'app-telemetry-consent-decline', 'app-telemetry-consent-privacy']) expect(ids).toContain(id)
    const texts = steps.map((step: { text?: string }) => step.text).filter(Boolean)
    // The first launch is Russian by product decision (DEFAULT_LOCALE_PREFERENCE = explicit ru),
    // so the prompt copy is asserted verbatim against the ru catalog the app renders.
    const { common: ru } = require('../../i18n/locales/ru/common')
    for (const key of ['consentTitle', 'consentLead', 'consentCrashes', 'consentUsage', 'consentQuests', 'consentWhere']) expect(texts).toContain(ru[`appTelemetry.${key}`])
    // Answer kept: after Yes and a cold restart the prompt stays absent and the switch is on.
    const restart = steps.findIndex((step: { op: string }) => step.op === 'terminate')
    const absentAfterRestart = steps.slice(restart).some((step: { id?: string; state?: string }) => step.id === 'app-telemetry-consent' && step.state === 'absent')
    expect(restart).toBeGreaterThan(0)
    expect(absentAfterRestart).toBe(true)
    expect(steps[steps.length - 1]).toMatchObject({ id: 'app-telemetry-toggle', state: 'value', value: '1' })
  })

  it('guest privacy scene changes the switch both ways, persists it and offers no account actions', () => {
    const steps = load('guest-privacy-settings.json').steps
    const toggles = steps.filter((step: { op: string }) => step.op === 'ensureSwitch').map((step: { on: boolean }) => step.on)
    expect(toggles).toEqual([true, false])
    expect(steps.filter((step: { text?: string; state?: string }) => step.text === 'Delete account' && step.state === 'absent')).toHaveLength(2)
    expect(steps.filter((step: { text?: string; state?: string }) => step.text === 'Log out' && step.state === 'absent')).toHaveLength(2)
    expect(steps[steps.length - 3]).toMatchObject({ id: 'app-telemetry-toggle', state: 'value', value: '0' })
  })

  it('eula scene checks Terms zero tolerance, the gate on login and registration, and the gate release', () => {
    const steps = load('eula-before-auth.json').steps
    expect(steps.some((step: { text?: string }) => step.text?.startsWith('We have zero tolerance for objectionable content and abusive users.'))).toBe(true)
    const gate = steps.map((step: { id?: string; state?: string }, i: number) => (step.id === 'auth-terms-gate-hint' ? `${i}:${step.state}` : null)).filter(Boolean)
    expect(gate.map((item: string) => item.split(':')[1])).toEqual(['exists', 'absent', 'exists', 'absent'])
    expect(steps.some((step: { text?: string }) => step.text === 'Create your MeTravel account')).toBe(true)
  })

  it('no-cookie scene asserts the absent cookie item and the no-tracking statement', () => {
    const steps = load('no-cookie-ui.json').steps
    expect(steps).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'footer-more-item-cookies', state: 'absent' }),
      expect.objectContaining({ text: 'Cookie settings', state: 'absent' }),
    ]))
    expect(steps.some((step: { text?: string }) => step.text?.includes('does not track you'))).toBe(true)
  })

  describe('readiness gate with synthetic passing rehearsals', () => {
    let directory: string
    const now = Date.parse('2026-11-30T12:00:00Z')
    const digest = (value: string) => createHash('sha256').update(value).digest('hex')
    const plan = (role: string, model: string, scenes: string[]) => {
      const candidate = { version: '1.0.6', build: '16', source: 'a'.repeat(40), origin: 'testflight' }
      const environment = { apiUrl: 'https://metravel.by', locale: 'en', accountRole: role, deviceModel: model }
      const fingerprint = 'c'.repeat(64)
      const requests = scenes.map((scene) => {
        const raw = fs.readFileSync(path.join(PROD, `${scene}.json`), 'utf8')
        const steps = JSON.parse(raw).steps
        fs.mkdirSync(path.join(directory, scene))
        fs.writeFileSync(path.join(directory, scene, 'report.json'), JSON.stringify({
          schemaVersion: 1, status: 'passed', exitCode: 0, layer: 'physical-ios', mode: 'rehearsal',
          scenario: { id: `app-review-prod-${scene}`, sha256: digest(raw) },
          runner: { sourceSha256: runnerSourceHash(), fingerprint },
          candidate, environment, observedCandidate: { version: '1.0.6', build: '16' },
          execution: {
            totalTestCount: 1, passedTests: 1, failedTests: 0, skippedTests: 0, expectedFailures: 0,
            identity: 'MetravelDeviceUITests/RunScriptTests/testRunScript()', scriptSha256: digest(JSON.stringify(steps)),
            completedSteps: steps.length, completedAssertions: steps.filter((step: { op: string }) => ['assert', 'waitUntil'].includes(step.op)).length,
          },
          startedAt: new Date(now - 120000).toISOString(), finishedAt: new Date(now - 60000).toISOString(),
        }))
        return { id: scene, path: path.relative(directory, path.join(PROD, `${scene}.json`)), report: `${scene}/report.json` }
      })
      return { schemaVersion: 1, purpose: 'app-review', candidate, environment, runnerFingerprint: fingerprint, scenes: requests }
    }
    beforeEach(() => { directory = makeTempDir('prod-scenarios-', { root: path.resolve('.codex-temp/native-recording-tests') }) })
    afterEach(() => fs.rmSync(directory, { recursive: true, force: true }))

    it('accepts the iPhone and iPad guest plans only with a matching passing rehearsal for each scene', () => {
      const iphone = plan('guest', 'iPhone14,4', GUEST_SCENES.filter((scene) => scene !== 'no-cookie-ui'))
      expect(validateReadiness(iphone, { directory, now })).toEqual([])
      const ipad = plan('guest', 'iPad14,1', ['no-cookie-ui'])
      expect(validateReadiness(ipad, { directory, now })).toEqual([])
      // A scenario edit after rehearsal invalidates exactly that scene.
      const report = path.join(directory, 'launch-cold/report.json')
      const changed = JSON.parse(fs.readFileSync(report, 'utf8'))
      changed.scenario.sha256 = digest('edited')
      fs.writeFileSync(report, JSON.stringify(changed))
      expect(validateReadiness(iphone, { directory, now })).toEqual(['launch-cold: scenario changed since rehearsal'])
    })
  })
})
