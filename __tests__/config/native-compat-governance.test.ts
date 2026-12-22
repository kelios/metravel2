/**
 * @jest-environment node
 *
 * Автостраж правил native-совместимости (docs/NATIVE_COMPAT_RULES.md).
 * Каждый кейс — реальный краш первого запуска native-приложения (2026-06-11).
 */

import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';

const ROOT = path.resolve(__dirname, '..', '..');
const SRC_DIRS = ['app', 'components', 'hooks', 'utils', 'screens', 'context', 'services', 'stores', 'api'];

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      walkSourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

const sourceFiles = SRC_DIRS.flatMap((d) => walkSourceFiles(path.join(ROOT, d)));

// Правило 3 по синтаксическому дереву, а не по литералу `import('x').then`:
// голый import() опасен и тогда, когда его результат сохраняют (переменная,
// присваивание, поле объекта) — его потом чейнят или отдают в React.lazy (#3846).
// Прозрачные обёртки (скобки, `as`, `!`, ветки тернарника) пропускаются.
//
// Функция-загрузчик, которая возвращает голый import() (`const load = () =>
// import('x')`), переносит ту же опасность на свой вызов: `load().then(...)`
// падает на native так же, как `import('x').then(...)` (#3849). Поэтому вызов
// загрузчика классифицируется как сам import(). Загрузчики находятся по всему
// дереву до неподвижной точки: функция, возвращающая вызов загрузчика, тоже
// загрузчик, а импорт по имени (`@/…` или относительный путь) связывает вызов
// с объявлением в другом модуле. async-функции загрузчиками не считаются:
// они сами возвращают настоящий Promise.
const PLATFORM_SUFFIX = /\.(web|native|ios|android)$/;
const SOURCE_EXT = /\.(tsx?|jsx?)$/;

function moduleKey(absPath: string): string {
  return absPath.replace(SOURCE_EXT, '').replace(PLATFORM_SUFFIX, '').replace(/\/index$/, '');
}

function resolveImportKey(fromFile: string, spec: string): string | null {
  if (spec.startsWith('@/')) return moduleKey(path.join(ROOT, spec.slice(2)));
  if (spec.startsWith('.')) return moduleKey(path.resolve(path.dirname(fromFile), spec));
  return null;
}

function unwrapTransparent(node: ts.Expression): ts.Expression[] {
  let expr = node;
  while (
    ts.isParenthesizedExpression(expr) ||
    ts.isAsExpression(expr) ||
    ts.isSatisfiesExpression(expr) ||
    ts.isNonNullExpression(expr) ||
    ts.isTypeAssertionExpression(expr)
  ) {
    expr = expr.expression;
  }
  if (ts.isConditionalExpression(expr)) return [...unwrapTransparent(expr.whenTrue), ...unwrapTransparent(expr.whenFalse)];
  return [expr];
}

const isAsync = (fn: ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration) =>
  (ts.getModifiers(fn) ?? []).some((m) => m.kind === ts.SyntaxKind.AsyncKeyword);

function returnedExpressions(fn: ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration): ts.Expression[] {
  if (ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) return [fn.body];
  const out: ts.Expression[] = [];
  const walk = (node: ts.Node) => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node) && node.expression) out.push(node.expression);
    ts.forEachChild(node, walk);
  };
  if (fn.body) ts.forEachChild(fn.body, walk);
  return out;
}

type ParsedModule = {
  file: string;
  source: ts.SourceFile;
  functions: Array<{ name: string; fn: ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration }>;
  imports: Map<string, { key: string; imported: string }>;
};

function parseModule(file: string, text: string): ParsedModule {
  const kind = /\.(tsx|jsx)$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const functions: ParsedModule['functions'] = [];
  const imports: ParsedModule['imports'] = new Map();
  const visit = (node: ts.Node) => {
    if (ts.isFunctionDeclaration(node) && node.name && node.body) {
      functions.push({ name: node.name.text, fn: node });
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const [init] = unwrapTransparent(node.initializer);
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) functions.push({ name: node.name.text, fn: init });
    } else if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.importClause?.namedBindings &&
      ts.isNamedImports(node.importClause.namedBindings) &&
      !node.importClause.isTypeOnly
    ) {
      const key = resolveImportKey(file, node.moduleSpecifier.text);
      if (key) {
        for (const el of node.importClause.namedBindings.elements) {
          imports.set(el.name.text, { key, imported: (el.propertyName ?? el.name).text });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { file, source, functions, imports };
}

function isImportCall(node: ts.Node): node is ts.CallExpression {
  return ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword;
}

// Голые import() и вызовы загрузчиков, которые чейнят или сохраняют.
function findUnwrappedDynamicImportsInModules(files: Array<[string, string]>): string[] {
  const modules = files.map(([file, text]) => parseModule(file, text));
  // moduleKey → имена загрузчиков, объявленных в модуле (и его платформенных вариантах).
  const loadersByModule = new Map<string, Set<string>>();
  const loaderNamesIn = (mod: ParsedModule): Set<string> => {
    const names = new Set(loadersByModule.get(moduleKey(mod.file)) ?? []);
    for (const [local, { key, imported }] of mod.imports) {
      if (loadersByModule.get(key)?.has(imported)) names.add(local);
    }
    return names;
  };
  const isBareSource = (expr: ts.Expression, loaders: Set<string>) =>
    unwrapTransparent(expr).some(
      (e) => isImportCall(e) || (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && loaders.has(e.expression.text)),
    );
  for (let changed = true; changed; ) {
    changed = false;
    for (const mod of modules) {
      const loaders = loaderNamesIn(mod);
      const key = moduleKey(mod.file);
      for (const { name, fn } of mod.functions) {
        if (loadersByModule.get(key)?.has(name) || isAsync(fn)) continue;
        if (!returnedExpressions(fn).some((expr) => isBareSource(expr, loaders))) continue;
        if (!loadersByModule.has(key)) loadersByModule.set(key, new Set());
        loadersByModule.get(key)!.add(name);
        loaders.add(name);
        changed = true;
      }
    }
  }

  const isAssignment = (op: ts.SyntaxKind) =>
    op === ts.SyntaxKind.EqualsToken ||
    op === ts.SyntaxKind.QuestionQuestionEqualsToken ||
    op === ts.SyntaxKind.BarBarEqualsToken ||
    op === ts.SyntaxKind.AmpersandAmpersandEqualsToken;
  const classify = (call: ts.CallExpression): string | null => {
    let child: ts.Node = call;
    let parent = call.parent;
    while (
      ts.isParenthesizedExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isSatisfiesExpression(parent) ||
      ts.isNonNullExpression(parent) ||
      ts.isTypeAssertionExpression(parent) ||
      (ts.isConditionalExpression(parent) && parent.condition !== child)
    ) {
      child = parent;
      parent = parent.parent;
    }
    if ((ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) && parent.expression === child) {
      return 'chained';
    }
    if (ts.isVariableDeclaration(parent) && parent.initializer === child) return 'stored';
    if (ts.isBinaryExpression(parent) && parent.right === child && isAssignment(parent.operatorToken.kind)) return 'stored';
    if (ts.isPropertyAssignment(parent) && parent.initializer === child) return 'stored';
    return null;
  };

  const hits: string[] = [];
  for (const mod of modules) {
    const loaders = loaderNamesIn(mod);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const viaLoader = ts.isIdentifier(node.expression) && loaders.has(node.expression.text) ? node.expression.text : null;
        if (isImportCall(node) || viaLoader) {
          const verdict = classify(node);
          if (verdict) {
            const line = mod.source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
            hits.push(`${mod.file}:${line} ${verdict}${viaLoader ? ` via ${viaLoader}()` : ''}`);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(mod.source);
  }
  return hits;
}

function findUnwrappedDynamicImports(file: string, text: string): string[] {
  return findUnwrappedDynamicImportsInModules([[file, text]]).map((hit) => hit.slice(file.length + 1));
}

describe('Native compatibility governance (docs/NATIVE_COMPAT_RULES.md)', () => {
  it('правило 2: каждый expo-* пакет существует в bundledNativeModules SDK и стоит blessed-версии (зомби типа expo-av ловятся здесь)', () => {
    const pkg = require(path.join(ROOT, 'package.json'));
    const blessed = require('expo/bundledNativeModules.json');
    const deps: Record<string, string> = pkg.dependencies ?? {};
    const expoPkgs = Object.keys(deps).filter((d) => d.startsWith('expo-'));

    const zombies = expoPkgs.filter((d) => !blessed[d]);
    const drifted = expoPkgs.filter((d) => blessed[d] && deps[d] !== blessed[d]);

    expect({ zombies, drifted }).toEqual({ zombies: [], drifted: [] });
  });

  describe('правило 3: import() и вызов загрузчика с голым import() чейнятся или сохраняются только через Promise.resolve(...)', () => {
    it('классификатор ловит чейн и сохранение, пропускает безопасные формы', () => {
      const unsafe = [
        "import('x').then(m => m)",
        "import('x')\n  .catch(() => null)",
        "(import('x') as Promise<unknown>).finally(() => null)",
        "const loader = import('x')",
        "const loader: Promise<unknown> = (import('x'))",
        "let loader; loader = import('x')",
        "let loader; loader ??= import('x')",
        "const loader = flag\n  ? import('x')\n  : null",
        "const registry = { map: import('x') }",
      ];
      const safe = [
        "const m = await import('x')",
        "const loader = Promise.resolve(import('x'))",
        "Promise.resolve(import('x')).then(m => m)",
        "const Lazy = React.lazy(() => import('x'))",
        "const [a, b] = await Promise.all([import('x'), import('y')])",
        "type M = typeof import('x')",
        "import { a } from 'x'",
      ];
      expect(unsafe.map((code) => [code, findUnwrappedDynamicImports('fixture.tsx', code).length])).toEqual(
        unsafe.map((code) => [code, 1]),
      );
      expect(safe.flatMap((code) => findUnwrappedDynamicImports('fixture.tsx', code))).toEqual([]);
    });

    it('вызов функции-загрузчика с голым import() классифицируется как сам import() (#3849)', () => {
      const unsafe = [
        "const load = () => import('x')\nload().then(m => m)",
        "const load = (): Promise<unknown> => (import('x') as Promise<unknown>)\nconst pending = load()",
        "function load() { return import('x') }\nload().catch(() => null)",
        "const load = function () { return flag ? import('x') : import('y') }\nlet p; p ??= load()",
        // Обёртка над загрузчиком — тоже загрузчик (неподвижная точка).
        "const inner = () => import('x')\nconst outer = () => inner()\nouter().finally(() => null)",
      ];
      const safe = [
        "const load = () => import('x')\nconst m = await load()",
        "const load = () => import('x')\nPromise.resolve(load()).then(m => m)",
        "const load = () => import('x')\nconst [m] = await Promise.all([load()])",
        "const load = () => import('x')\nconst [mod, pending] = startImport(load())",
        "const load = () => import('x')\nconst Lazy = React.lazy(() => load())",
        // async-функция сама возвращает настоящий Promise.
        "const load = async () => import('x')\nload().then(m => m)",
        "async function load() { return import('x') }\nconst pending = load()",
        // Внутренний return вложенной функции не делает внешнюю загрузчиком.
        "function outer() { const f = () => import('x'); return null }\nouter().then",
        "const load = () => Promise.resolve(import('x'))\nload().then(m => m)",
      ];
      expect(unsafe.map((code) => [code, findUnwrappedDynamicImports('fixture.tsx', code).length])).toEqual(
        unsafe.map((code) => [code, 1]),
      );
      expect(safe.flatMap((code) => findUnwrappedDynamicImports('fixture.tsx', code))).toEqual([]);
    });

    it('загрузчик из другого модуля связывается по импорту (@/ и относительный путь, платформенные варианты)', () => {
      const loaderFile = path.join(ROOT, 'services', 'fixture', 'loadThing.ts');
      const loader = "export const loadThing = () => import('./thing')";
      const hits = findUnwrappedDynamicImportsInModules([
        [loaderFile, loader],
        [path.join(ROOT, 'hooks', 'a.ts'), "import { loadThing } from '@/services/fixture/loadThing'\nloadThing().then(m => m)"],
        [path.join(ROOT, 'services', 'fixture', 'b.web.ts'), "import { loadThing as lt } from './loadThing'\nconst p = lt()"],
        [path.join(ROOT, 'hooks', 'c.ts'), "import { loadThing } from '@/services/fixture/loadThing'\nconst m = await loadThing()"],
        // Тёзка из другого модуля загрузчиком не считается.
        [path.join(ROOT, 'hooks', 'd.ts'), "import { loadThing } from '@/services/other'\nloadThing().then(m => m)"],
      ]).map((hit) => path.relative(ROOT, hit));
      expect(hits).toEqual([
        'hooks/a.ts:2 chained via loadThing()',
        'services/fixture/b.web.ts:2 stored via lt()',
      ]);
    });

    it('дерево исходников соблюдает правило', () => {
      const offenders = findUnwrappedDynamicImportsInModules(
        sourceFiles.map((file) => [file, fs.readFileSync(file, 'utf8')] as [string, string]),
      ).map((hit) => path.relative(ROOT, hit));
      expect(offenders).toEqual([]);
    });
  });

  it('правило 1: babel применяет react-native-web только для web-платформы', () => {
    const babel = fs.readFileSync(path.join(ROOT, 'babel.config.js'), 'utf8');
    expect(babel).toMatch(/api\.caller\([\s\S]{0,80}?platform/);
    expect(babel).toMatch(/isWeb\s*&&\s*['"]react-native-web['"]/);
    expect(babel).not.toMatch(/!isTest\s*&&\s*['"]react-native-web['"]/);
  });

  it('правило 4: web-роль listitem не передаётся в View без Platform-гейта', () => {
    // Прямой JSX-атрибут role="listitem" валит Android; допустим только
    // условный спред вида Platform.OS === 'web' ? ({ role: 'listitem' }) : {}.
    // `webAccessibilityProps` — только подсказка типов, платформу он не проверяет.
    const directAttr = /\brole=["']listitem["']|webAccessibilityProps\(\{[^}]*\brole: ["']listitem["']/;
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      if (/\.web\.(ts|tsx)$/.test(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      if (directAttr.test(text)) offenders.push(path.relative(ROOT, file));
    }
    expect(offenders).toEqual([]);
  });

  it('правило 8: expo-file-system импортируется только через /legacy (главный экспорт бросает legacy-методы в рантайме на SDK 56)', () => {
    // `import ... from 'expo-file-system'` / `require('expo-file-system')` без
    // суффикса /legacy: на native `writeAsStringAsync`/`cacheDirectory`/... теперь
    // THROW в рантайме (node_modules/expo-file-system/.../legacyWarnings.ts).
    // Безопасно — только entry 'expo-file-system/legacy' (тот же API, без throw).
    // Если когда-нибудь перейдём на новый File/Paths API — добавить его в whitelist.
    const bareFs = /(?:from\s*|require\(\s*)['"]expo-file-system['"]/;
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      const text = fs.readFileSync(file, 'utf8');
      if (bareFs.test(text)) offenders.push(path.relative(ROOT, file));
    }
    expect(offenders).toEqual([]);
  });

  it('правило 9: нет навигации с web-хеш-якорем (#id) — на native router игнорит хеш и открывает корень роута', () => {
    // router.push/replace/navigate с литералом, содержащим '#' (напр.
    // '/quests/x/y#quest-review-section') — это web-only scroll-to-id. На native
    // хеша нет → попадаешь на старт экрана. Использовать params + обработку
    // в самом экране (или модалку), а не якорь.
    const hashNav = /router\.(push|replace|navigate)\(\s*[`'"][^`'"]*#/;
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      const text = fs.readFileSync(file, 'utf8');
      if (hashNav.test(text)) offenders.push(path.relative(ROOT, file));
    }
    expect(offenders).toEqual([]);
  });

  it('правило 11: подложка-Pressable, оборачивающая лист или меню, не accessible — иначе iOS склеивает пункты в один элемент', () => {
    // Pressable/Touchable* по умолчанию accessible={true}: обёртка-подложка
    // превращает все пункты в один accessibility-элемент (меню профиля 1.0.6:
    // «Settings, Log out of your account», XCTest не нажимает «Settings»).
    // Ловим несамозакрытые теги со стилем *overlay/*backdrop и onPress, а также
    // листы-«глушители» тапа; оба обязаны нести accessible={false}.
    const openTag = /<(Pressable|TouchableOpacity|TouchableWithoutFeedback|TouchableHighlight)\b(?:=>|[^<>])*?>/gs;
    const backdropStyle = /style=\{[^}]*\bstyles\.\w*(?:overlay|backdrop)\b/i;
    const swallowPress = /onPress=\{\s*\(\s*\w*\s*\)\s*=>\s*(?:undefined|\w+\.stopPropagation\(\))\s*\}/;
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      if (!file.endsWith('.tsx') || /\.web\.tsx$/.test(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      for (const match of text.matchAll(openTag)) {
        const tag = match[0];
        if (tag.endsWith('/>') || /accessible=\{false\}/.test(tag)) continue;
        const isBackdrop = backdropStyle.test(tag) && /\bonPress=/.test(tag);
        if (!isBackdrop && !swallowPress.test(tag)) continue;
        const line = text.slice(0, match.index).split('\n').length;
        offenders.push(`${path.relative(ROOT, file)}:${line}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
