/**
 * @jest-environment node
 *
 * Автостраж правил native-совместимости (docs/NATIVE_COMPAT_RULES.md).
 * Каждый кейс — реальный краш первого запуска native-приложения (2026-06-11).
 */

import * as fs from 'fs';
import * as path from 'path';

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

  it('правило 3: нет прямых .then/.catch/.finally на import(...) — только через Promise.resolve(...)', () => {
    // Ловим `import('x').then(` / `.catch(` / `.finally(` в т.ч. с переносами строк,
    // но не Promise.resolve(import('x')).then(...) — там чейн идёт после `)`.
    const direct = /(?<!Promise\.resolve\(\s{0,8})import\(\s*['"][^'"]+['"]\s*\)\s*[\r\n\s]*\.(then|catch|finally)\(/;
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      const text = fs.readFileSync(file, 'utf8');
      if (direct.test(text)) offenders.push(path.relative(ROOT, file));
    }
    expect(offenders).toEqual([]);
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
