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
function findUnwrappedDynamicImports(file: string, text: string): string[] {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const hits: string[] = [];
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
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const verdict = classify(node);
      if (verdict) hits.push(`${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${verdict}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return hits;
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

  describe('правило 3: import() чейнится или сохраняется только через Promise.resolve(...)', () => {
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

    it('дерево исходников соблюдает правило', () => {
      const offenders = sourceFiles.flatMap((file) =>
        findUnwrappedDynamicImports(file, fs.readFileSync(file, 'utf8')).map(
          (hit) => `${path.relative(ROOT, file)}:${hit}`,
        ),
      );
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
    const directAttr = /\brole=["']listitem["']/;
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
