import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { mapIncomingAppLinkToHref } from '@/utils/incomingAppLinks';
import { makeTempDir, runCli } from './cli-test-utils';

const {
  FLOW_ROOT, loadManifest, assertJunitPass, validateSelection, runBounded, assertSimulatorFamily, assertScreenshotArtifacts, assertNonDebuggableAndroid,
} = require('../../scripts/native-e2e-lib');
const { acquireDeviceLock, findConflictingNativeProcesses } = require('../../scripts/native-device-lock');

describe('native e2e source and result contract', () => {
  const { manifest } = loadManifest();
  const valid = {
    suite: 'guest-smoke', platform: 'ios-simulator', device: 'fixture-simulator',
    account: 'guest', locale: 'ru', build: '22', version: '1.0.0', 'api-url': 'http://localhost:8000',
  };

  it('validates the real flows without claiming complete App Review coverage', () => {
    const loaded = loadManifest();
    expect(loaded.files).toContain('auth-consent-entry.yaml');
    expect(loaded.definitionSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(Object.values(manifest.suites).every((suite: any) => suite.completeReviewScenes.length === 0)).toBe(true);
  });

  it('handles first launch before selecting a real iPhone catalogue pin', () => {
    const commands = (file: string) => YAML.parseAllDocuments(
      fs.readFileSync(path.join(FLOW_ROOT, file), 'utf8'),
    )[1].toJSON();
    const flow = commands('quest-catalog-map-ios.yaml');
    expect(flow[0].runFlow).toEqual({ file: 'launch.yaml', env: { GUEST_CATALOG_SMOKE: '1' } });
    const launch = commands('launch.yaml');
    const guest = launch.find((step: any) => step.runFlow?.when?.true?.includes('GUEST_CATALOG_SMOKE'));
    expect(guest.runFlow.when.platform).toBe('iOS');
    const decline = { id: 'app-telemetry-consent-decline' };
    expect(guest.runFlow.commands).toEqual(expect.arrayContaining([
      { tapOn: { ...decline, optional: true } }, { assertNotVisible: decline },
    ]));
    expect(JSON.stringify(launch)).not.toContain('app-telemetry-consent-accept');

    // Reject the oversized 170×467 accessibility frame from the failed run.
    const pin = { text: '^Квест$', width: 48, height: 58, tolerance: 6 };
    const expand = flow.find((step: any) => step.repeat).repeat;
    expect(expand.commands[0].runFlow.when.notVisible).toEqual(pin);
    const tap = flow.findIndex((step: any) => step.tapOn?.text === pin.text);
    expect(flow[tap - 2]).toEqual({ assertVisible: pin });
    expect(flow[tap - 1]).toEqual({ takeScreenshot: 'ios-catalog-marker' });
    expect(flow[tap]).toEqual({ tapOn: { ...pin, index: 0 } });
    expect(flow[tap + 1].extendedWaitUntil.visible.id).toBe('quest-route-strip');
    expect(JSON.stringify(flow)).not.toContain('"point":');
  });

  it('uses only supported OS app links except the explicit warm rejection test', () => {
    const appLinks: string[] = [];
    let negativeLinks = 0;
    let currentFile = '';
    const collect = (value: unknown): void => {
      if (!value || typeof value !== 'object') return;
      const command = value as Record<string, unknown>;
      if ('openLink' in command) {
        const link = typeof command.openLink === 'string'
          ? command.openLink
          : (command.openLink as { link?: string })?.link;
        if (link === 'metravel://qa-native-unsupported' && currentFile === 'app-link-quest-repeat.yaml') {
          negativeLinks += 1;
          expect(mapIncomingAppLinkToHref(link)).toBeNull();
        } else if (link?.startsWith('metravel://') || link?.startsWith('https://metravel.by/')) appLinks.push(link);
      }
      Object.values(command).forEach(collect);
    };
    // Standalone entry flows used by assertion sidecars are not manifest suites.
    // They must obey the same real OS-link policy as the registered suites.
    const files = fs.readdirSync(FLOW_ROOT).filter((file) => file.endsWith('.yaml'));
    expect(files).toContain('userpoints-map-entry.yaml');
    for (const file of files) {
      currentFile = file;
      YAML.parseAllDocuments(fs.readFileSync(path.join(FLOW_ROOT, file), 'utf8'))
        .forEach((doc) => collect(doc.toJSON()));
    }
    expect(appLinks.length).toBeGreaterThan(0);
    expect(negativeLinks).toBe(1);
    // Auth uses internal UI navigation; OS /login and /registration links are
    // intentionally rejected by the app's existing incoming-link policy.
    expect(appLinks.filter((link) => mapIncomingAppLinkToHref(link) === null)).toEqual([]);
  });

  it('checks article 816 in the app on cold and both warm HTTPS opens, even below the iPhone fold (#4539)', () => {
    const commands = (file: string) =>
      YAML.parseAllDocuments(fs.readFileSync(path.join(FLOW_ROOT, file), 'utf8'))[1].toJSON();
    const flow = commands('app-link-article-repeat.yaml');
    const article = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/ai-index/raw/travels/816.json'), 'utf8'));
    const link = `https://metravel.by/travels/${article.slug}`;
    const check = 'assert-app-link-article.yaml';
    const opens = flow.flatMap((step: { openLink?: string }, index: number) => step.openLink ? [index] : []);
    expect(opens).toHaveLength(3);
    for (const index of opens) {
      expect(flow.slice(index, index + 3)).toEqual([
        { openLink: link }, { runFlow: 'confirm-ios-app-link.yaml' }, { runFlow: check },
      ]);
    }
    const assertions = commands(check);
    const branch = (os: string) => assertions.find((step: { runFlow?: { when?: { platform?: string } } }) =>
      step.runFlow?.when?.platform === os).runFlow.commands;
    expect(branch('Android')[0].extendedWaitUntil.visible).toEqual({ id: 'travel-details-hero' });
    const ios = branch('iOS');
    expect(ios[0].extendedWaitUntil.visible).toEqual({ id: 'travel-details-scroll' });
    expect(ios[1].scrollUntilVisible).toMatchObject({ element: { id: 'slider-caption' }, direction: 'DOWN' });
    expect(ios[1].scrollUntilVisible.timeout).toBeLessThanOrEqual(15000);
    expect(ios[2].assertVisible).toEqual({ id: 'footer-item-quests' });
    expect(assertions.at(-1).assertVisible.text).toBe(
      '^Вечерний Рынок Вроцлава после дождя: огни ярмарки, ёлка и отражения на брусчатке$',
    );
    expect(flow.at(-1).assertNotVisible).toEqual({ id: 'travel-details-scroll' });
  });

  it('preserves the already attached app process during native-map entry', () => {
    const documents = YAML.parseAllDocuments(fs.readFileSync(path.join(FLOW_ROOT, 'userpoints-map-entry.yaml'), 'utf8'));
    expect(documents).toHaveLength(2);
    const commands = documents[1].toJSON();
    expect(Array.isArray(commands)).toBe(true);
    expect(commands.length).toBeGreaterThan(0);
    // The sidecar binds the running PID before entry. Restart, clear, links,
    // subflows or scripts cannot replace ordinary in-app navigation here.
    for (const command of commands) {
      expect(command).not.toBeNull();
      expect(typeof command).toBe('object');
      const keys = Object.keys(command);
      expect(keys).toHaveLength(1);
      expect(['extendedWaitUntil', 'tapOn', 'assertVisible']).toContain(keys[0]);
    }
  });

  it.each([
    { platform: 'ios-physical' }, { device: '' }, { locale: 'en' }, { account: 'seeded' },
    { suite: 'recommendations', platform: 'ios-simulator' }, { build: '22 extra' },
    { 'api-url': 'https://user:secret@metravel.by' }, { 'api-url': 'https://metravel.by/api?token=secret' },
  ])('rejects unsupported targets or ambiguous run metadata: %p', (override) => {
    expect(() => validateSelection(manifest, { ...valid, ...override })).toThrow();
  });

  it('accepts an explicit supported selection', () => {
    expect(validateSelection(manifest, valid).account).toBe('guest');
  });

  it('blocks unimplemented isolation and development release smoke before device selection', () => {
    expect(() => validateSelection(manifest, { ...valid, suite: 'quest-ios-offline-cold' })).toThrow(/network controller/);
    expect(() => validateSelection(manifest, { ...valid, suite: 'release-app-links-repeat', 'dev-client': true })).toThrow(/Release-only/);
    expect(() => validateSelection(manifest, { ...valid, suite: 'release-app-links-repeat' })).toThrow(/signed device artifact/);
    expect(validateSelection(manifest, { ...valid, platform: 'android', suite: 'release-app-links-repeat' }).releaseOnly).toBe(true);
  });

  it('requires actual installed Android non-debuggable flag evidence', () => {
    expect(() => assertNonDebuggableAndroid('versionName=1.0.0\nversionCode=22')).toThrow(/non-debuggable/);
    expect(() => assertNonDebuggableAndroid('  pkgFlags=[ HAS_CODE DEBUGGABLE ]')).toThrow(/non-debuggable/);
    expect(() => assertNonDebuggableAndroid('  pkgFlags=[ HAS_CODE ]\n  flags=[ HAS_CODE DEBUGGABLE ]')).toThrow(/non-debuggable/);
    expect(() => assertNonDebuggableAndroid('  pkgFlags=[ HAS_CODE ALLOW_BACKUP ]')).not.toThrow();
  });

  it('fails closed on missing or mismatched simulator family', () => {
    const suite = manifest.suites['ipad-book-settings-rotation'];
    expect(() => assertSimulatorFamily({ deviceTypeIdentifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-16' }, suite)).toThrow(/iPad/);
    expect(() => assertSimulatorFamily({}, suite)).toThrow(/iPad/);
    expect(() => assertSimulatorFamily({ deviceTypeIdentifier: 'com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M4' }, suite)).not.toThrow();
  });

  it('requires non-empty PNG evidence for every declared screenshot', () => {
    const root = makeTempDir('native-e2e-images-');
    try {
      expect(() => assertScreenshotArtifacts(root, ['expected'])).toThrow();
      fs.writeFileSync(path.join(root, 'expected.png'), 'not a PNG');
      expect(() => assertScreenshotArtifacts(root, ['expected'])).toThrow(/invalid screenshot/);
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==', 'base64');
      // Correct IHDR and IEND with no image data must fail even with valid CRCs.
      fs.writeFileSync(path.join(root, 'expected.png'), Buffer.concat([png.subarray(0, 33), png.subarray(-12)]));
      expect(() => assertScreenshotArtifacts(root, ['expected'])).toThrow(/invalid screenshot/);
      const corrupted = Buffer.from(png);
      corrupted[42] ^= 1;
      fs.writeFileSync(path.join(root, 'expected.png'), corrupted);
      expect(() => assertScreenshotArtifacts(root, ['expected'])).toThrow(/invalid screenshot/);
      fs.writeFileSync(path.join(root, 'expected.png'), png);
      expect(assertScreenshotArtifacts(root, ['expected'])).toBe(1);
      expect(() => assertScreenshotArtifacts(root, ['expected', 'other'])).toThrow();
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it('accepts a complete Maestro screenshots/ layout without copying or weakening PNG checks', () => {
    const root = makeTempDir('native-e2e-nested-images-');
    const nested = path.join(root, 'screenshots');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==', 'base64');
    try {
      fs.mkdirSync(nested);
      fs.writeFileSync(path.join(nested, 'marker.png'), png);
      expect(() => assertScreenshotArtifacts(root, ['marker', 'intro'])).toThrow(/invalid screenshot/);
      fs.writeFileSync(path.join(nested, 'intro.png'), png);
      expect(assertScreenshotArtifacts(root, ['marker', 'intro'])).toBe(2);
      expect(fs.existsSync(path.join(root, 'marker.png'))).toBe(false);
      fs.writeFileSync(path.join(nested, 'intro.png'), 'not a PNG');
      expect(() => assertScreenshotArtifacts(root, ['marker', 'intro'])).toThrow(/invalid screenshot/);
      fs.writeFileSync(path.join(nested, 'intro.png'), png);
      fs.writeFileSync(path.join(root, 'marker.png'), png);
      expect(assertScreenshotArtifacts(root, ['marker', 'intro'])).toBe(2);
      fs.unlinkSync(path.join(nested, 'marker.png'));
      expect(() => assertScreenshotArtifacts(root, ['marker', 'intro'])).toThrow(/Incomplete screenshot layout/);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it('rejects conflicting, invalid and symlinked duplicates in Maestro layouts', () => {
    const root = makeTempDir('native-e2e-conflicting-images-');
    const nested = path.join(root, 'screenshots');
    const direct = path.join(root, 'marker.png');
    const inner = path.join(nested, 'marker.png');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==', 'base64');
    const other = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWOYNm3afwAGSgLC3tfsoQAAAABJRU5ErkJggg==', 'base64');
    try {
      fs.mkdirSync(nested);
      fs.writeFileSync(direct, png);
      fs.writeFileSync(inner, other);
      expect(assertScreenshotArtifacts(nested, ['marker'])).toBe(1);
      expect(() => assertScreenshotArtifacts(root, ['marker'])).toThrow(/Conflicting screenshot/);
      fs.writeFileSync(inner, png);
      expect(assertScreenshotArtifacts(root, ['marker'])).toBe(1);
      fs.writeFileSync(direct, 'not a PNG');
      expect(() => assertScreenshotArtifacts(root, ['marker'])).toThrow(/invalid screenshot/);
      fs.writeFileSync(direct, png);
      fs.unlinkSync(inner);
      fs.symlinkSync(direct, inner);
      expect(() => assertScreenshotArtifacts(root, ['marker'])).toThrow(/invalid screenshot/);
      fs.unlinkSync(inner);
      fs.rmdirSync(nested);
      fs.symlinkSync(root, nested, 'dir');
      expect(() => assertScreenshotArtifacts(root, ['marker'])).toThrow(/Invalid screenshot directory/);
      fs.unlinkSync(nested);
      expect(() => assertScreenshotArtifacts(root, ['../marker'])).toThrow(/Invalid screenshot name/);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it('requires a real successful JUnit testcase', () => {
    expect(assertJunitPass('<testsuites><testsuite tests="1" failures="0"><testcase name="flow"/></testsuite></testsuites>')).toBe(1);
  });

  it.each([
    '', '<testsuite tests="0"/>', '<report><testcase/></report>',
    '<testsuite><testcase><skipped/></testcase></testsuite>',
    '<testsuite><testcase><failure/></testcase></testsuite>',
    '<testsuite errors="1"><testcase/></testsuite>',
    '<testsuite><testcase><error/></testcase></testsuite>',
    '<testsuite><testcase></testsuite>',
    '<testsuites failures="1"><testsuite><testcase/></testsuite></testsuites>',
    '<testsuites errors="1"><testsuite><testcase/></testsuite></testsuites>',
    '<testsuites skipped="1"><testsuite><testcase/></testsuite></testsuites>',
  ])('does not turn missing, malformed, failed or skipped JUnit into pass', (xml) => {
    expect(() => assertJunitPass(xml)).toThrow();
  });

  it('checks dismiss and reopen, not just the presence of a review modal', () => {
    const flow = fs.readFileSync(path.join(FLOW_ROOT, 'quest-reviews.yaml'), 'utf8');
    expect(flow.match(/id: "quest-reviews-close"/g)).toHaveLength(2);
    expect(flow).toMatch(/assertNotVisible:\s+id: "quest-reviews-modal"/);
    expect(flow).toMatch(/assertNotVisible:\s+id: "quest-reviews-error"/);
  });
});

describe('native device exclusivity and bounded subprocesses', () => {
  let root: string;
  beforeEach(() => {
    root = makeTempDir('native-e2e-unit-', { root: path.resolve('.codex-temp') });
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('creates fixtures in a selected ignored root and bounds fixture CLI execution', () => {
    const selectedRoot = path.join(root, 'nested');
    const fixture = makeTempDir('fixture-', { root: selectedRoot });
    expect(path.dirname(fixture)).toBe(selectedRoot);
    expect(fs.statSync(fixture).isDirectory()).toBe(true);
    const started = Date.now();
    const result = runCli(process.execPath, ['-e', 'setInterval(() => {}, 10000)'], { timeoutMs: 100 });
    expect(result.status).not.toBe(0);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('blocks the same device and allows a distinct target; release is idempotent', () => {
    const release = acquireDeviceLock({ device: 'target-one', root });
    expect(() => acquireDeviceLock({ device: 'target-one', root })).toThrow(/reserved/);
    const other = acquireDeviceLock({ device: 'target-two', root });
    other();
    release();
    release();
    acquireDeviceLock({ device: 'target-one', root })();
    const locks = fs.readdirSync(path.join(root, '.codex-temp/ops'));
    expect(locks).toHaveLength(0);
  });

  // #3314: a lock whose owner died refused every later device run until removed by hand.
  it('takes over the lock of a dead owner; a live or unreadable owner still reserves the device', async () => {
    const { spawn } = require('node:child_process');
    const { createHash } = require('node:crypto');
    // A pid that certainly belonged to a process and is gone (same pattern as metravelToken.test.ts).
    const dead = spawn(process.execPath, ['-e', 'process.exit(0)'], { stdio: 'ignore' });
    const deadPid = dead.pid;
    await new Promise<void>((resolve, reject) => { dead.on('error', reject); dead.on('close', () => resolve()); });
    const lock = path.join(root, '.codex-temp/ops',
      `native-device-${createHash('sha256').update('target-dead').digest('hex').slice(0, 20)}.lock`);
    fs.mkdirSync(path.dirname(lock), { recursive: true });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      fs.writeFileSync(lock, JSON.stringify({ pid: deadPid, token: 'gone', name: 'ended-session' }));
      const release = acquireDeviceLock({ device: 'target-dead', root });
      expect(JSON.parse(fs.readFileSync(lock, 'utf8'))).toMatchObject({ pid: process.pid, name: 'native-e2e' });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('ended-session'));
      expect(() => acquireDeviceLock({ device: 'target-dead', root })).toThrow(/reserved.*Do not wait or retry/);
      release();
      expect(fs.existsSync(lock)).toBe(false);

      for (const content of [JSON.stringify({ pid: process.pid, token: 'live' }), 'not json', JSON.stringify({ token: 'no pid' })]) {
        fs.writeFileSync(lock, content);
        expect(() => acquireDeviceLock({ device: 'target-dead', root })).toThrow(/reserved/);
        expect(fs.readFileSync(lock, 'utf8')).toBe(content);
      }
      fs.unlinkSync(lock);
    } finally {
      warn.mockRestore();
    }
  });

  it('does not delete a replaced owner or persist the private device identifier', () => {
    const release = acquireDeviceLock({ device: 'private-device-id', root });
    const dir = path.join(root, '.codex-temp/ops');
    const lock = path.join(dir, fs.readdirSync(dir)[0]);
    expect(fs.readFileSync(lock, 'utf8')).not.toContain('private-device-id');
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, token: 'replacement' }));
    release();
    expect(fs.existsSync(lock)).toBe(true);
  });

  it('detects an unwrapped device operation, excluding the current command and ancestors', () => {
    const processes = '10 1 maestro --device target test flow.yaml\n20 10 node native-e2e.js --device target\n30 1 xcodebuild test -destination id=target\n40 1 maestro --device other test flow.yaml';
    expect(findConflictingNativeProcesses('target', processes, 20).map((row: any) => row.pid)).toEqual([30]);
  });

  it('preserves non-zero exit status without retry', async () => {
    const logPath = path.join(root, 'subprocess.log');
    const result = await runBounded(process.execPath, ['-e', 'process.stderr.write("fixture failure"); process.exit(7)'], { timeoutMs: 3000, logPath });
    expect(result.code).toBe(7);
    expect(fs.readFileSync(logPath, 'utf8')).toBe('fixture failure');
  });

  it('physical helper requires an explicit target and preserves devicectl failures', () => {
    const helper = path.resolve('scripts/ios-device-qa.sh');
    const run = (script: string) => runCli('bash', ['-c', 'source "$1"; ' + script, 'fixture', helper], {
      env: { IOS_QA_OUT: root, IOS_QA_DEVICE: '' }, timeoutMs: 10000,
    });
    expect(run('xcrun() { return 0; }; Launch').status).toBe(1);
    expect(run('UseDevice fixture; xcrun() { return 42; }; Launch').status).toBe(42);
    for (const command of ['AppInfo', 'Pid', 'Kill']) {
      expect(run(`UseDevice fixture; xcrun() { return 42; }; ${command}`).status).toBe(42);
    }
    expect(run('UseDevice fixture; xcrun() { return 0; }; Kill').status).toBe(0);
    expect(run('UseDevice fixture; xcrun() { echo "passcodeRequired: true"; }; Unlocked').status).toBe(1);
    expect(run('UseDevice fixture; xcrun() { echo "passcodeRequired: false"; }; Unlocked').status).toBe(0);
    expect(run('UseDevice fixture; xcrun() { echo "unrecognized format"; }; Unlocked').status).toBe(1);
    expect(run('UseDevice fixture; xcrun() { echo "passcodeRequired: falsehood"; }; Unlocked').status).toBe(1);
    expect(run('UseDevice fixture; xcrun() { echo "passcodeRequired: false"; echo "passcodeRequired: true"; }; Unlocked').status).toBe(1);
  });

  it.each(['nonzero', 'missing-junit'])('stops the real CLI after the first failed flow: %s', (mode) => {
    // Fake tools exercise orchestration, not a device. Never retain synthetic
    // pass evidence or call the machine's actual adb/Maestro executables.
    const calls = path.join(root, 'maestro-calls.jsonl');
    const adb = path.join(root, 'adb');
    const maestro = path.join(root, 'maestro');
    fs.writeFileSync(adb, '#!/usr/bin/env node\nprocess.stdout.write(process.argv.includes("get-state") ? "device\\n" : "versionCode=22 versionName=1.0.0\\n");\n', { mode: 0o700 });
    fs.writeFileSync(maestro, `#!/usr/bin/env node
const fs = require('node:fs');
if (process.argv.includes('--version')) { process.stdout.write('fixture-maestro'); process.exit(0); }
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify(process.argv.slice(2)) + '\\n');
process.exit(${mode === 'nonzero' ? 9 : 0});
`, { mode: 0o700 });
    const result = runCli(process.execPath, [path.resolve('scripts/native-e2e.js'),
      '--suite', 'quest-regression', '--platform', 'android', '--device', path.basename(root),
      '--account', 'guest', '--locale', 'ru', '--version', '1.0.0', '--build', '22',
      '--api-url', 'http://localhost:8000',
    ], {
      env: { PATH: `${root}${path.delimiter}${process.env.PATH}`, MAESTRO_BIN: maestro },
      timeoutMs: 10000,
    });
    const reportPath = result.stdout.match(/native-e2e fail: (.+report\.json)/)?.[1];
    try {
      expect(result.status).toBe(1);
      expect(reportPath).toBeDefined();
      const report = JSON.parse(fs.readFileSync(reportPath!, 'utf8'));
      expect(report).toMatchObject({ status: 'fail', recordingReady: false, completeReviewScenes: [] });
      expect(report.flows).toHaveLength(1);
      expect(report.flows[0]).toMatchObject({ file: 'quest-reviews.yaml', status: 'fail' });
      expect(fs.readFileSync(calls, 'utf8').trim().split('\n')).toHaveLength(1);
    } finally {
      if (reportPath?.startsWith(path.resolve('.codex-temp/native-e2e') + path.sep)) fs.rmSync(path.dirname(reportPath), { recursive: true, force: true });
    }
  });

  it('bounds a hung subprocess and supports cancellation before spawning', async () => {
    const hung = await runBounded(process.execPath, ['-e', 'setInterval(() => {}, 10000)'], { timeoutMs: 100 });
    expect(hung).toMatchObject({ code: 124, timedOut: true });
    const abort = new AbortController();
    abort.abort();
    expect(await runBounded('not-a-real-command', [], { timeoutMs: 100, signal: abort.signal })).toMatchObject({ code: 130, cancelled: true });
  });

  it('kills its remaining process group when the main child closes early', async () => {
    const pidPath = path.join(root, 'descendant.pid');
    const descendant = 'process.on("SIGTERM",()=>{}); setInterval(()=>{},10000)';
    const script = `const fs=require('node:fs'); const {spawn}=require('node:child_process'); const p=spawn(process.execPath,['-e',${JSON.stringify(descendant)}],{stdio:'ignore'}); fs.writeFileSync(${JSON.stringify(pidPath)},String(p.pid)); p.unref();`;
    const kill = jest.spyOn(process, 'kill');
    try {
      const result = await runBounded(process.execPath, ['-e', script], { timeoutMs: 3000 });
      expect(result.code).toBe(0);
      expect(kill.mock.calls.some(([pid, signal]) => pid < 0 && signal === 'SIGKILL')).toBe(true);
    } finally {
      kill.mockRestore();
      if (fs.existsSync(pidPath)) {
        try { process.kill(Number(fs.readFileSync(pidPath, 'utf8')), 'SIGKILL'); } catch { /* Already killed with its group. */ }
      }
    }
  });
});
