import fs from 'fs';
import path from 'path';
import { makeTempDir, removeDir, runCli, writeTextFile } from './cli-test-utils';

/**
 * Регрессия #3468 (RED-TEST-ON-MAIN-OUTSIDE-GATE-001): до push идут тесты,
 * которые импортируют или подменяют изменённый модуль.
 *
 * Образец — `__tests__/app/tripCreateScreen.authGate.test.tsx` и коммит
 * `8791989d1`: тест подменял `@/utils/tripPlanLinks` целиком, импортёр начал
 * брать из модуля новое имя, тест покраснел — а шаг до push его не выбирал:
 * выборка была рукописным списком областей, не графом.
 *
 * Отбор идёт на временном проекте настоящим Jest (`--findRelatedTests`), от
 * состояния рабочего дерева не зависит. Каждый запуск Jest — около секунды,
 * поэтому файл не входит в `test:governance`.
 */

const {
  selectRelatedTests,
  formatRelatedSelection,
  findMockingTests,
  findDocContractTests,
  findTreeScannerTests,
  findPatchContractTests,
  findExecutableScriptReferences,
  patchedPackageOf,
  listTestFiles,
  listGraphTests,
  moduleKey,
  mockSpecifierKey,
} = require('@/scripts/related-jest-tests');
const { RELATED_TESTS_RULE } = require('@/scripts/pre-push-guards');

const repoRoot = process.cwd();
const RUNNER = path.join(repoRoot, 'scripts/run-pre-push-guards.js');

const AUTH_GATE_TEST = '__tests__/app/create.authGate.test.js';
const MOCK_ONLY_TEST = '__tests__/app/menu.test.js';
const TRANSITIVE_TEST = '__tests__/screens/create.test.js';
const UNRELATED_TEST = '__tests__/utils/other.test.js';
const DOC_TEST = '__tests__/docs/guide.test.js';
const LOCALE_CONSUMER_TEST = '__tests__/screens/greeting.test.js';
const LOCALE_SUITE_TEST = '__tests__/i18n/parity.test.js';

const temporaryRoots: string[] = [];
afterAll(() => {
  for (const root of temporaryRoots.splice(0)) removeDir(root);
});

/**
 * Цепочка как в инциденте: экран → разбор черновика → ссылки. Тест экрана
 * подменяет модуль ссылок целиком и отдаёт только `buildLink`.
 */
const fixtureProject = ({ authGateBody }: { authGateBody: string }): string => {
  const root = makeTempDir('related-jest-fixture-');
  temporaryRoots.push(root);
  const write = (relativePath: string, content: string) => writeTextFile(path.join(root, relativePath), content);

  write('package.json', `${JSON.stringify({ name: 'related-jest-fixture', private: true })}\n`);
  write(
    'jest.config.js',
    "module.exports = { testEnvironment: 'node', transform: {}, testMatch: ['**/__tests__/**/*.test.js'], moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' } };\n"
  );
  write('utils/links.js', 'exports.buildLink = (id) => `/trips/${id}`;\nexports.firstParam = (value) => (Array.isArray(value) ? value[0] : value);\n');
  write('utils/intake.js', "const { firstParam } = require('@/utils/links');\nexports.readDraft = (params) => ({ title: firstParam(params.title) });\n");
  write('screens/create.js', "const { readDraft } = require('@/utils/intake');\nexports.createScreen = (params) => readDraft(params).title;\n");
  write('utils/other.js', 'exports.other = () => 1;\n');
  write('i18n/locales/ru/common.js', "exports.hello = 'Привет';\n");
  write('screens/greeting.js', "const { hello } = require('@/i18n/locales/ru/common');\nexports.greeting = () => hello;\n");
  write('docs/guide.md', '# Guide\n');

  write(
    AUTH_GATE_TEST,
    "jest.mock('@/utils/links', () => ({ buildLink: () => '/stub' }));\n" +
      "const { createScreen } = require('@/screens/create');\n" +
      `test('auth gate', () => {\n${authGateBody}\n});\n`
  );
  // Подмена без единого импортёра в графе теста: граф Jest такой тест не находит.
  write(MOCK_ONLY_TEST, "jest.doMock('../../utils/links', () => ({}));\nconst { other } = require('@/utils/other');\ntest('menu', () => { expect(other()).toBe(1); });\n");
  write(TRANSITIVE_TEST, "const { createScreen } = require('@/screens/create');\ntest('title', () => { expect(createScreen({ title: ['A'] })).toBe('A'); });\n");
  write(UNRELATED_TEST, "const { other } = require('@/utils/other');\ntest('other', () => { expect(other()).toBe(1); });\n");
  write(DOC_TEST, "const fs = require('fs');\ntest('guide', () => { expect(fs.readFileSync('docs/guide.md', 'utf8')).toContain('Guide'); });\n");
  write(LOCALE_CONSUMER_TEST, "const { greeting } = require('@/screens/greeting');\ntest('greeting', () => { expect(greeting()).toBe('Привет'); });\n");
  write(LOCALE_SUITE_TEST, "const ru = require('@/i18n/locales/ru/common');\ntest('parity', () => { expect(Object.keys(ru)).toEqual(['hello']); });\n");
  return root;
};

const GREEN_BODY = "  expect(typeof createScreen).toBe('function');";
// Импортёр берёт из подменённого модуля `firstParam`, а подмена его не отдаёт — как в `8791989d1`.
const RED_BODY = "  expect(createScreen({ title: ['A'] })).toBe('A');";

describe('related Jest tests for a changed module (#3468)', () => {
  let root = '';
  beforeAll(() => {
    root = fixtureProject({ authGateBody: GREEN_BODY });
  });

  it('selects the test that replaces the changed module through jest.mock, in the graph or not', () => {
    const selection = selectRelatedTests({ changedFiles: ['utils/links.js'], root });

    expect(selection.mocks).toEqual([AUTH_GATE_TEST, MOCK_ONLY_TEST]);
    // Тест с подменой, но без импортёра модуля в своём графе находит только просмотр `jest.mock`.
    expect(selection.mocksOutsideGraph).toEqual([MOCK_ONLY_TEST]);
    expect(selection.selected).toEqual(expect.arrayContaining([AUTH_GATE_TEST, MOCK_ONLY_TEST]));
    expect(selection.selected).not.toContain(UNRELATED_TEST);
  }, 60_000);

  it('selects the test that imports the changed module transitively', () => {
    const selection = selectRelatedTests({ changedFiles: ['utils/links.js'], root });

    // create.test → screens/create → utils/intake → utils/links: два звена до изменённого файла.
    expect(selection.graph).toEqual([AUTH_GATE_TEST, TRANSITIVE_TEST]);
    expect(selection.selected).toContain(TRANSITIVE_TEST);
    expect(selection.overCeiling).toBe(false);
    expect(selection.notRun).toEqual([]);

    // Изменён импортёр, а не сам подменённый модуль, — ровно случай `tripPlanDraftIntake.ts`.
    const viaImporter = selectRelatedTests({ changedFiles: ['utils/intake.js'], root });
    expect(viaImporter.selected).toEqual([AUTH_GATE_TEST, TRANSITIVE_TEST]);
  }, 60_000);

  it('adds the changed test itself, the doc contract and leaves out what another step already runs', () => {
    const selection = selectRelatedTests({ changedFiles: ['docs/guide.md', UNRELATED_TEST, 'utils/gone.js'], root });
    expect(selection.docContracts).toEqual([DOC_TEST]);
    expect(selection.changedTests).toEqual([UNRELATED_TEST]);
    // Удалённый модуль графу не отдаётся: Jest такого пути не знает.
    expect(selection.graphInputs).toEqual([UNRELATED_TEST]);
    expect(selection.selected).toEqual([DOC_TEST, UNRELATED_TEST]);

    const deduplicated = selectRelatedTests({ changedFiles: ['utils/links.js'], root, alreadyRun: [TRANSITIVE_TEST] });
    expect(deduplicated.selected).toEqual([AUTH_GATE_TEST, MOCK_ONLY_TEST]);
  }, 60_000);

  it('does not truncate silently above the ceiling: runs the mandatory tests and reports the rest with a command', () => {
    const selection = selectRelatedTests({ changedFiles: ['utils/links.js'], root, ceiling: 1 });

    expect(selection.overCeiling).toBe(true);
    // Обязательные идут и сверх потолка: подмена изменённого модуля — прямой повод карточки.
    expect(selection.selected).toEqual([AUTH_GATE_TEST, MOCK_ONLY_TEST]);
    expect(selection.notRun).toEqual([TRANSITIVE_TEST]);

    const report = formatRelatedSelection(selection).join('\n');
    expect(report).toContain('граф Jest даёт 2 тестов, потолок 1');
    expect(report).toContain('НЕ ЗАПУЩЕНО 1');
    expect(report).toContain(RELATED_TESTS_RULE.fullCommand);

    // Ручной шаг (`--full`) потолка не знает и запускает весь граф.
    const full = selectRelatedTests({ changedFiles: ['utils/links.js'], root, ceiling: 1, full: true });
    expect(full.overCeiling).toBe(false);
    expect(full.selected).toEqual([AUTH_GATE_TEST, MOCK_ONLY_TEST, TRANSITIVE_TEST]);
    expect(formatRelatedSelection(full).join('\n')).not.toContain('НЕ ЗАПУЩЕНО');
  }, 60_000);

  it('runs the data suite instead of expanding locale files through the graph, and says so', () => {
    const changedFiles = ['i18n/locales/ru/common.js'];
    const selection = selectRelatedTests({ changedFiles, root });

    expect(selection.graphInputs).toEqual([]);
    expect(selection.dataSuites).toEqual([LOCALE_SUITE_TEST]);
    expect(selection.selected).toEqual([LOCALE_SUITE_TEST]);
    const report = formatRelatedSelection(selection).join('\n');
    expect(report).toContain('i18n/locales/');
    expect(report).toContain('__tests__/i18n');
    expect(report).toContain(RELATED_TESTS_RULE.fullCommand);

    const full = selectRelatedTests({ changedFiles, root, full: true });
    expect(full.graph).toEqual([LOCALE_SUITE_TEST, LOCALE_CONSUMER_TEST]);
    expect(full.dataSuites).toEqual([LOCALE_SUITE_TEST]);
  }, 60_000);

  it('names the whole remaining suite as not run when the diff changes the Jest config, and --full runs it', () => {
    // Граф по конфигурации и setup пуст, а затронут весь набор: молча «0 тестов» быть не должно.
    const selection = selectRelatedTests({ changedFiles: ['jest.config.js', 'utils/other.js'], root });

    expect(selection.wholeSuiteFiles).toEqual(['jest.config.js']);
    expect(selection.selected).toEqual([MOCK_ONLY_TEST, UNRELATED_TEST]);
    expect(selection.notRun).toHaveLength(5);
    const report = formatRelatedSelection(selection).join('\n');
    expect(report).toContain('изменена конфигурация, setup или зависимости Jest (jest.config.js)');
    expect(report).toContain('НЕ ЗАПУЩЕНО 5');
    expect(report).toContain(RELATED_TESTS_RULE.fullCommand);

    const full = selectRelatedTests({ changedFiles: ['__mocks__/svg.js'], root, full: true });
    expect(full.selected).toHaveLength(7);
    expect(full.notRun).toEqual([]);
  }, 60_000);

  it('makes the step green and counts the tests it ran', () => {
    writeTextFile(path.join(root, 'changed.txt'), 'utils/links.js\n');
    const result = runCli(process.execPath, [RUNNER, '--related-only', '--changed-files-file', path.join(root, 'changed.txt')], { cwd: root });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('pre-push-guards: related tests: 3 к запуску');
    expect(result.stdout).toContain('pre-push-guards: PASS (0 guards, 3 related tests, ');
  }, 120_000);
});

describe('a red related test (#3468)', () => {
  it('makes the step red and names the test', () => {
    const root = fixtureProject({ authGateBody: RED_BODY });
    writeTextFile(path.join(root, 'changed.txt'), 'utils/intake.js\n');
    const result = runCli(process.execPath, [RUNNER, '--related-only', '--changed-files-file', path.join(root, 'changed.txt')], { cwd: root });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('firstParam is not a function');
    expect(result.stderr).toContain(`pre-push-guards: FAILED related tests (exit 1) — красные тесты, связанные с diff'ом: ${AUTH_GATE_TEST}`);
    expect(result.stdout).not.toContain('pre-push-guards: PASS');
  }, 120_000);

  it('makes the step red when Jest fails on its config instead of selecting nothing', () => {
    const root = fixtureProject({ authGateBody: GREEN_BODY });
    writeTextFile(path.join(root, 'jest.config.js'), "throw new Error('broken jest config');\n");
    writeTextFile(path.join(root, 'changed.txt'), 'utils/links.js\n');
    const result = runCli(process.execPath, [RUNNER, '--related-only', '--changed-files-file', path.join(root, 'changed.txt')], { cwd: root });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('pre-push-guards: failed: jest --listTests --findRelatedTests failed');
    expect(result.stdout).not.toContain('pre-push-guards: PASS');
  }, 120_000);

  it('makes the step red when the changed files cannot be determined', () => {
    // Вне git без явного списка scope не собрать: пустая выборка не должна выглядеть зелёной.
    const root = fixtureProject({ authGateBody: GREEN_BODY });
    const result = runCli(process.execPath, [RUNNER, '--related-only'], { cwd: root, env: { GIT_CEILING_DIRECTORIES: path.dirname(root) } });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('pre-push-guards: FAILED related tests (exit 1) — изменённые файлы не определены');
    expect(result.stdout).not.toContain('pre-push-guards: PASS');
  }, 120_000);
});

describe('jest.mock path matching', () => {
  it('treats extension, platform suffix and index as the same module', () => {
    for (const file of ['utils/links.ts', 'utils/links.web.tsx', 'utils/links/index.ts', 'utils/links.native.js']) {
      expect(moduleKey(file)).toBe('utils/links');
    }
    expect(moduleKey('components/Foo.styles.ts')).toBe('components/Foo.styles');
    expect(mockSpecifierKey('@/utils/links', '__tests__/app/a.test.tsx')).toBe('utils/links');
    expect(mockSpecifierKey('../../utils/links.web', '__tests__/app/a.test.tsx')).toBe('utils/links');
    expect(mockSpecifierKey('./helper', '__tests__/app/a.test.tsx')).toBe('__tests__/app/helper');
    expect(mockSpecifierKey('react-native', '__tests__/app/a.test.tsx')).toBe('');
  });

  it('reads jest.mock, jest.doMock and a deleted module', () => {
    const root = makeTempDir('related-jest-mocks-');
    temporaryRoots.push(root);
    writeTextFile(path.join(root, '__tests__/a/mock.test.ts'), "jest.mock('@/utils/links');\n");
    writeTextFile(path.join(root, '__tests__/a/doMock.test.tsx'), 'jest\n  .doMock(\n    "../../utils/links",\n    () => ({}),\n  );\n');
    writeTextFile(path.join(root, '__tests__/a/requireOnly.test.ts'), "const links = require('@/utils/links');\n");
    writeTextFile(path.join(root, '__tests__/a/otherModule.test.ts'), "jest.mock('@/utils/linksExtra');\n");

    expect(findMockingTests(['utils/links.ts'], root)).toEqual(['__tests__/a/doMock.test.tsx', '__tests__/a/mock.test.ts']);
    // Удалённый модуль в рабочем дереве отсутствует, но подмена несуществующего пути роняет тест.
    expect(findMockingTests(['utils/linksExtra.ts'], root)).toEqual(['__tests__/a/otherModule.test.ts']);
    expect(findMockingTests(['docs/x.md', '__tests__/a/mock.test.ts'], root)).toEqual([]);
  });

  it('selects the contract test of a changed shell script or CI config by its quoted path', () => {
    const root = makeTempDir('related-jest-text-');
    temporaryRoots.push(root);
    writeTextFile(path.join(root, '__tests__/s/deploy.test.ts'), "const text = read('scripts/deploy.sh');\n");
    writeTextFile(path.join(root, '__tests__/s/ci.test.ts'), 'const text = read(".github/workflows/ci.yml");\n');
    writeTextFile(path.join(root, '__tests__/s/comment.test.ts'), '// `scripts/deploy.sh` только в комментарии\n');

    expect(findDocContractTests(['scripts/deploy.sh', '.github/workflows/ci.yml'], root)).toEqual(['__tests__/s/ci.test.ts', '__tests__/s/deploy.test.ts']);
  });
});

/**
 * #3682 → #3836, #3838, #3839, #2928: тест, который сам обходит каталог, граф Jest
 * не находит — новая мобильная спека или `import().then` в компоненте краснели
 * только в полном Jest. Сканер дерева входит в обязательную часть выборки.
 */
describe('tree scanner tests (#2928, #3838)', () => {
  const SCANNER_TEST = '__tests__/e2e/profileScan.test.js';

  it('selects the scanner for a new file in its tree, even above the ceiling, and nothing else', () => {
    const root = fixtureProject({ authGateBody: GREEN_BODY });
    writeTextFile(
      path.join(root, SCANNER_TEST),
      "const fs = require('fs');\ntest('scan', () => { expect(fs.readdirSync('e2e').length).toBeGreaterThan(0); });\n"
    );
    writeTextFile(path.join(root, 'e2e/new-mobile.spec.js'), "test.use({ isMobile: true });\n");
    const treeScanners = [{ test: SCANNER_TEST, inputs: ['e2e/'] }, { test: '__tests__/e2e/missing.test.js', inputs: ['e2e/'] }];

    const selection = selectRelatedTests({ changedFiles: ['e2e/new-mobile.spec.js', 'utils/links.js'], root, ceiling: 1, treeScanners });
    expect(selection.scanners).toEqual([SCANNER_TEST]);
    expect(selection.overCeiling).toBe(true);
    expect(selection.selected).toEqual(expect.arrayContaining([SCANNER_TEST]));
    expect(formatRelatedSelection(selection)[0]).toContain('сканеры дерева 1');

    expect(selectRelatedTests({ changedFiles: ['utils/other.js'], root, treeScanners }).scanners).toEqual([]);
    expect(selectRelatedTests({ changedFiles: ['e2e/new-mobile.spec.js'], root, treeScanners, alreadyRun: [SCANNER_TEST] }).scanners).toEqual([]);
  }, 60_000);

  it('registers real scanner tests and picks them for a new spec, component and lint config', () => {
    const tests = listTestFiles(repoRoot);
    for (const scanner of RELATED_TESTS_RULE.treeScanners) expect({ test: scanner.test, exists: tests.includes(scanner.test) }).toEqual({ test: scanner.test, exists: true });

    expect(findTreeScannerTests(['e2e/brand-new-mobile.spec.ts'], RELATED_TESTS_RULE.treeScanners, tests)).toEqual([
      '__tests__/e2e/consentBannerLocators.governance.test.ts',
      '__tests__/e2e/mobileProfileGuard.test.ts',
      '__tests__/e2e/moreSheetController.governance.test.ts',
      '__tests__/e2e/nativeSelectKeys.governance.test.ts',
    ]);
    expect(findTreeScannerTests(['components/layout/newHandler.ts'], RELATED_TESTS_RULE.treeScanners, tests)).toEqual([
      '__tests__/config/native-compat-governance.test.ts',
    ]);
    expect(findTreeScannerTests(['eslint.config.js'], RELATED_TESTS_RULE.treeScanners, tests)).toEqual(['__tests__/scripts/eslint-config.test.ts']);
    // testID баннера читается из исходника, а не импортом.
    expect(findTreeScannerTests(['components/layout/ConsentBanner.tsx'], RELATED_TESTS_RULE.treeScanners, tests)).toEqual([
      '__tests__/config/native-compat-governance.test.ts',
      '__tests__/e2e/consentBannerLocators.governance.test.ts',
    ]);
    // Новый скрипт — сканер записи общего `.env` (#3849) и сканер синхронного stdin (#2844):
    // 12.12.2026 `scripts/lift-task-commit.js` ушёл в main с синхронным вызовом процесса и опцией `input`, шаг его не выбрал.
    expect(findTreeScannerTests(['scripts/new-build-step.js'], RELATED_TESTS_RULE.treeScanners, tests)).toEqual([
      '__tests__/scripts/sharedDotenvWriters.governance.test.ts',
      '__tests__/scripts/sync-stdin-policy.test.ts',
    ]);
    expect(findTreeScannerTests(['build-prod.sh'], RELATED_TESTS_RULE.treeScanners, tests)).toEqual([
      '__tests__/scripts/sharedDotenvWriters.governance.test.ts',
    ]);
    // Точный вход `eslint.config.js` не совпадает с похожим путём вне каталогов сканеров.
    expect(findTreeScannerTests(['docs/RULES.md', 'config/eslint.config.js.bak'], RELATED_TESTS_RULE.treeScanners, tests)).toEqual([]);
  });

  it('keeps the native-compat scanner inputs in step with the directories the test walks', () => {
    const scanner = RELATED_TESTS_RULE.treeScanners.find((entry: { test: string }) => entry.test.endsWith('native-compat-governance.test.ts'));
    const source = fs.readFileSync(path.join(repoRoot, scanner.test), 'utf8');
    const walked = [...(source.match(/const SRC_DIRS = \[([^\]]+)\]/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map(([, dir]) => `${dir}/`);
    expect(walked.length).toBeGreaterThan(0);
    expect(scanner.inputs).toEqual(expect.arrayContaining(walked));
  });
});

/**
 * #3929 (RED-TEST-ON-MAIN-OUTSIDE-GATE-001): патч зависимости правит файлы в
 * `node_modules`, которых граф Jest не знает. `2d27d0680` добавил патчем
 * `expo-router` поле в событие `replace`, и `ExpoWebBrowserHistory.test.ts`
 * ушёл в `main` красным: шаг до push по изменённому `.patch` не выбирал ничего.
 */
describe('contract tests of a changed dependency patch (#3929)', () => {
  const DEEP_IMPORT_TEST = '__tests__/navigation/history.test.ts';
  const ROOT_IMPORT_TEST = '__tests__/navigation/link.test.ts';
  const MOCKED_TEST = '__tests__/screens/mocked.test.ts';
  const PARTIAL_MOCK_TEST = '__tests__/screens/partialMock.test.ts';
  const INSTALLED_FILE_TEST = '__tests__/scripts/installedFile.test.ts';
  const SCOPED_JOIN_TEST = '__tests__/scripts/scopedJoin.test.ts';
  const PATCH_TEXT_TEST = '__tests__/scripts/patchText.test.ts';
  const COMMENT_TEST = '__tests__/screens/comment.test.ts';
  const NEIGHBOUR_TEST = '__tests__/screens/neighbour.test.ts';

  const patchFixture = (): string => {
    const root = makeTempDir('related-jest-patch-');
    temporaryRoots.push(root);
    const write = (relativePath: string, content: string) => writeTextFile(path.join(root, relativePath), content);
    write(DEEP_IMPORT_TEST, "import { createBrowserHistory } from 'expo-router/build/global-state/browserHistory.js'\n");
    write(ROOT_IMPORT_TEST, 'const { Link } = require("expo-router")\n');
    // Подмена целиком: код пакета тест не исполняет.
    write(MOCKED_TEST, "jest.mock('expo-router', () => ({ useRouter: () => ({}) }))\nimport { useRouter } from 'expo-router'\n");
    write(PARTIAL_MOCK_TEST, "jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), useRouter: jest.fn() }))\nimport { useRouter } from 'expo-router'\n");
    write(INSTALLED_FILE_TEST, "const text = fs.readFileSync(path.join(ROOT, 'node_modules/expo-router/head.js'), 'utf8')\n");
    write(SCOPED_JOIN_TEST, "const entry = path.join(ROOT, 'node_modules', '@scope', 'server', 'node', 'render.js')\n");
    write(PATCH_TEXT_TEST, "const patch = fs.readFileSync(path.join(__dirname, '../../patches/@scope+server+2.0.0.patch'), 'utf8')\n");
    write(COMMENT_TEST, "// шим `expo-router` бросает в dev\nimport { screen } from '@/screens/expo-router/local'\n");
    write(NEIGHBOUR_TEST, "import { Stack } from 'expo-router-extra'\nimport x from 'expo-router-extra/build/x'\n");
    return root;
  };

  it('reads the package from the patch-package file name', () => {
    expect(patchedPackageOf('patches/expo-router+58.0.28.patch')).toBe('expo-router');
    expect(patchedPackageOf('patches/@expo+metro-config+58.0.19.patch')).toBe('@expo/metro-config');
    expect(patchedPackageOf('patches/@scope+parent++@scope+child+1.0.0.patch')).toBe('@scope/child');
    // patch-package 8: dev-only patch and a patch sequence after the version.
    expect(patchedPackageOf('patches/@expo+metro-config+58.0.19.dev.patch')).toBe('@expo/metro-config');
    expect(patchedPackageOf('patches/expo-router+58.0.28+001+initial.patch')).toBe('expo-router');
    expect(patchedPackageOf('patches/@scope+server+2.0.0+002.patch')).toBe('@scope/server');
    expect(patchedPackageOf('patches/expo-router.patch')).toBe('');
    expect(patchedPackageOf('patches/.gitkeep')).toBe('');
    expect(patchedPackageOf('docs/patches/expo-router+58.0.28.patch')).toBe('');
  });

  it('selects the tests that load the patched package or read its installed files, not the ones that replace it', () => {
    const root = patchFixture();

    expect(findPatchContractTests(['patches/expo-router+58.0.28.patch'], root)).toEqual([
      DEEP_IMPORT_TEST,
      ROOT_IMPORT_TEST,
      PARTIAL_MOCK_TEST,
      INSTALLED_FILE_TEST,
    ].sort());
    // Путь к файлу scoped-пакета собран из сегментов: литерала `@scope/server` в тесте нет.
    expect(findPatchContractTests(['patches/@scope+server+2.0.0.patch'], root)).toEqual([SCOPED_JOIN_TEST]);
    expect(findPatchContractTests(['utils/links.js', 'patches/.gitkeep'], root)).toEqual([]);
  });

  it('keeps patch contracts mandatory above the ceiling, adds the test that reads the patch text and reports both', () => {
    const root = patchFixture();
    // Смена версии патча — удаление старого файла и новый: оба пути называют тот же пакет.
    const selection = selectRelatedTests({
      changedFiles: ['patches/@scope+server+1.0.0.patch', 'patches/@scope+server+2.0.0.patch'],
      root,
      ceiling: 0,
    });

    expect(selection.patchContracts).toEqual([SCOPED_JOIN_TEST]);
    expect(selection.docContracts).toEqual([PATCH_TEXT_TEST]);
    expect(selection.selected).toEqual([PATCH_TEXT_TEST, SCOPED_JOIN_TEST]);
    expect(formatRelatedSelection(selection)[0]).toContain('контракты патчей 1');
    expect(selectRelatedTests({ changedFiles: ['patches/@scope+server+2.0.0.patch'], root, alreadyRun: [SCOPED_JOIN_TEST] }).patchContracts).toEqual([]);
  });

  it('names the whole suite as not run for a patch of a package Jest loads in every test setup', () => {
    const root = patchFixture();
    // `jest.config.js` → пресет `jest-expo` → `@react-native/jest-preset/jest/setup.js`.
    const selection = selectRelatedTests({ changedFiles: ['patches/@react-native+jest-preset+0.88.0.patch'], root });

    expect(selection.wholeSuiteFiles).toEqual(['patches/@react-native+jest-preset+0.88.0.patch']);
    expect(selection.notRun).toEqual(listTestFiles(root).sort());
    expect(formatRelatedSelection(selection).join('\n')).toContain(`НЕ ЗАПУЩЕНО ${selection.notRun.length}`);
    expect(selectRelatedTests({ changedFiles: ['patches/expo-router+58.0.28.patch'], root }).wholeSuiteFiles).toEqual([]);

    // Реестр сверяется с настоящей цепочкой setup, а не только с фикстурой.
    const preset = fs.readFileSync(path.join(repoRoot, 'node_modules', 'jest-expo', 'jest-preset.js'), 'utf8');
    expect(fs.readFileSync(path.join(repoRoot, 'jest.config.js'), 'utf8')).toContain("require('jest-expo/jest-preset')");
    expect(preset).toContain('@react-native/jest-preset');
    expect(RELATED_TESTS_RULE.wholeSuitePatchedPackages).toEqual(['jest-expo', '@react-native/jest-preset']);
  });

  it('selects ExpoWebBrowserHistory.test.ts for the file list of 2d27d0680', () => {
    const selection = selectRelatedTests({
      changedFiles: ['__tests__/components/travel/expoAnchorEntryRace.dom.web.test.ts', 'patches/expo-router+58.0.28.patch'],
      root: repoRoot,
    });

    expect(selection.patchContracts).toEqual(expect.arrayContaining([
      '__tests__/navigation/ExpoWebBrowserHistory.test.ts',
      '__tests__/navigation/ExpoLoaderClientRetryBackoff.test.ts',
    ]));
    expect(selection.selected).toContain('__tests__/navigation/ExpoWebBrowserHistory.test.ts');
  }, 60_000);
});

/**
 * 21.12.2026 (`6d8ed9c48`): правка `githooks/pre-push` сломала
 * `install-git-hooks.test.ts`, а шаг до push выбрал 5 тестов, и ни один хук не
 * запускал. У хука нет расширения: граф Jest его не знает, поиск по пути документа
 * брал только `.md/.json/.sh/...`, а тест строит путь не к файлу, а к каталогу —
 * через `HOOKS_DIR` из `scripts/install-git-hooks.js`.
 */
describe('tests of a changed extensionless executable (githooks)', () => {
  const INSTALL_TEST = '__tests__/scripts/installHooks.test.js';
  const SCOPE_TEST = '__tests__/scripts/preCommitScope.test.js';
  const DIR_TEST = '__tests__/scripts/hooksDir.test.js';
  const SKIP_LIST_TEST = '__tests__/utils/skipList.test.js';
  const DOCKER_TEST = '__tests__/scripts/docker.test.js';

  const hooksFixture = (): string => {
    const root = fixtureProject({ authGateBody: GREEN_BODY });
    const write = (relativePath: string, content: string, mode?: number) => {
      writeTextFile(path.join(root, relativePath), content);
      if (mode) fs.chmodSync(path.join(root, relativePath), mode);
    };
    write('githooks/pre-push', '#!/bin/sh\nnpm run check:preflight\n', 0o755);
    // Без бита исполнения: исполняемым файл делает shebang (как после checkout без core.fileMode).
    write('githooks/pre-commit', '#!/bin/sh\nnpm run guard:pre-commit\n', 0o644);
    write('services/api/Dockerfile', 'FROM node:22\n');
    // Загрузчик строит путь к каталогу хуков; тест берёт его отсюда и литерала каталога не держит.
    write('scripts/install-hooks.js', "const path = require('path');\nexports.HOOKS_DIR = path.join(process.cwd(), 'githooks');\n");
    // Второй загрузчик называет сам хук сегментами, без пути к каталогу.
    write('scripts/run-pre-push.js', "const path = require('path');\nexports.HOOK = path.join(process.cwd(), 'githooks', 'pre-push');\n");
    // Упоминание в комментарии загрузчиком не делает.
    write('scripts/notes.js', '// хуки лежат в `githooks/`, см. `path.join(ROOT, githooks)`\nexports.notes = 1;\n');
    write(INSTALL_TEST, "const { HOOKS_DIR } = require('@/scripts/install-hooks');\ntest('hooks dir', () => { expect(HOOKS_DIR).toBeTruthy(); });\n");
    write(SCOPE_TEST, "const path = require('path');\nconst hook = path.join(process.cwd(), 'githooks/pre-commit');\ntest('hook', () => { expect(hook).toBeTruthy(); });\n");
    write(DIR_TEST, "const path = require('path');\nconst dir = path.join(process.cwd(), 'githooks');\ntest('dir', () => { expect(dir).toBeTruthy(); });\n");
    write(SKIP_LIST_TEST, "const SKIPPED = ['githooks', 'docs'];\ntest('skip', () => { expect(SKIPPED).toHaveLength(2); });\n");
    write(DOCKER_TEST, "const text = require('fs').readFileSync('services/api/Dockerfile', 'utf8');\ntest('image', () => { expect(text).toContain('node'); });\n");
    return root;
  };

  it('selects the test that runs the hook through the loader of its directory, for pre-push', () => {
    const root = hooksFixture();
    const selection = selectRelatedTests({ changedFiles: ['githooks/pre-push'], root });

    expect(selection.scriptLoaders).toEqual(['scripts/install-hooks.js', 'scripts/run-pre-push.js']);
    expect(selection.scriptContracts).toEqual([DIR_TEST, INSTALL_TEST]);
    expect(selection.selected).toEqual([DIR_TEST, INSTALL_TEST]);
    // Голое имя каталога в списке исключений — не путь к хукам.
    expect(selection.selected).not.toContain(SKIP_LIST_TEST);
    expect(formatRelatedSelection(selection)[0]).toContain('исполняемые файлы 2 (загрузчиков 2)');
  }, 60_000);

  it('selects the test that names pre-commit by path, and keeps hook tests above the ceiling', () => {
    const root = hooksFixture();
    const selection = selectRelatedTests({ changedFiles: ['githooks/pre-commit', 'utils/links.js'], root, ceiling: 0 });

    expect(selection.docContracts).toEqual([SCOPE_TEST]);
    expect(selection.overCeiling).toBe(true);
    expect(selection.selected).toEqual(expect.arrayContaining([DIR_TEST, INSTALL_TEST, SCOPE_TEST]));
    expect(selection.selected).not.toContain(SKIP_LIST_TEST);
  }, 60_000);

  it('counts a deleted hook next to live hooks and reads a non-executable extensionless file only by path', () => {
    const root = hooksFixture();
    expect(findExecutableScriptReferences(['githooks/post-merge'], root)).toEqual({ tests: [DIR_TEST], loaders: ['scripts/install-hooks.js'] });
    // Удалённый файл без расширения там, где исполняемых нет, обхода каталога не запускает.
    expect(findExecutableScriptReferences(['scripts/old-bin', 'docs/README'], root)).toEqual({ tests: [], loaders: [] });
    expect(findExecutableScriptReferences(['services/api/Dockerfile', 'githooks/README.md', '.gitignore'], root)).toEqual({ tests: [], loaders: [] });
    expect(findDocContractTests(['services/api/Dockerfile'], root)).toEqual([DOCKER_TEST]);
  });

  it('selects install-git-hooks.test.ts for pre-push and pre-commit-scope.test.ts for pre-commit in this repository', () => {
    const prePush = selectRelatedTests({ changedFiles: ['githooks/pre-push'], root: repoRoot });
    const recoveryLoader = 'scripts/lib/reviewedNumericC67UaRecovery.js';
    const successorLoader = 'scripts/lib/reviewedNumericV29NativeContext.js';
    // Each OFF transition verifies the checked-in hook files during release.
    const transitionLoaders = [
      'scripts/lib/reviewedNumericOffOnlyCurrentTransition193e.js',
      'scripts/lib/reviewedNumericOffOnlyCurrentTransition4830.js',
      'scripts/lib/reviewedNumericOffOnlyCurrentTransition693161.js',
    ];
    const releaseLoaders = [recoveryLoader, ...transitionLoaders, successorLoader];
    const expectedLoaders = ['scripts/install-git-hooks.js', ...releaseLoaders];
    const recoveryGraph = listGraphTests(releaseLoaders, repoRoot);
    for (const loader of transitionLoaders) {
      expect(recoveryGraph).toContain('__tests__/' + loader.replace('/lib/', '/').replace(/\.js$/, '.test.ts'));
    }
    expect(recoveryGraph).toContain('__tests__/scripts/reviewedNumericC67UaRecovery.test.ts');
    expect(recoveryGraph).toContain('__tests__/scripts/reviewedNumericV29NativeContext.test.ts');
    expect(prePush.scriptLoaders).toEqual(expectedLoaders);
    expect(prePush.selected).toEqual(expect.arrayContaining(recoveryGraph));
    expect(prePush.selected).toContain('__tests__/scripts/install-git-hooks.test.ts');

    const preCommit = selectRelatedTests({ changedFiles: ['githooks/pre-commit'], root: repoRoot });
    expect(preCommit.selected).toEqual(expect.arrayContaining([
      '__tests__/scripts/install-git-hooks.test.ts',
      '__tests__/scripts/pre-commit-scope.test.ts',
    ]));
    expect(preCommit.scriptLoaders).toEqual(expectedLoaders);
    expect(preCommit.selected).toEqual(expect.arrayContaining(recoveryGraph));
    // The independently enumerated recovery graph is now legitimately selected.
    // Keep the original bound for everything outside that graph.
    expect(preCommit.selected.filter((test: string) => !recoveryGraph.includes(test)).length).toBeLessThanOrEqual(5);
  }, 60_000);
});

describe('mandatory related Jest memory recycle', () => {
  it.each(['1', '0'])('normalizes the exact idle heap limit only for complete related mode %s', (mode) => {
    const { JEST_BIN_PATH } = require('@/scripts/related-jest-tests');
    const result = runCli(process.execPath, [JEST_BIN_PATH, '--showConfig'], {
      cwd: repoRoot,
      env: { MT_RELATED_FORBID_FOCUS: mode },
    });
    expect(result.status).toBe(0);
    const { globalConfig } = JSON.parse(result.stdout);
    if (mode === '1') expect(globalConfig.workerIdleMemoryLimit).toBe(1024 * 1024 * 1024);
    else expect(globalConfig.workerIdleMemoryLimit).toBeUndefined();
  });
});
