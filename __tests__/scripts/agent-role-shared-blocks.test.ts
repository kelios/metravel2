import fs from 'node:fs';
import path from 'node:path';

// #3277: блоки «Статус на борде», «Проверка по platform impact» и слои
// доказательств iOS были скопированы в 7, 8 и 5 ролей. Текст живёт один раз в
// `docs/AGENT_ROLE_CONTRACTS.md`, роль держит ссылку и свои отличия.
// #3372: тот же блок «Проверка по platform impact» остался в 13 скиллах
// `.claude/skills` — тест смотрел только роли. Теперь он читает и скиллы.
// #3472: у отчёта приёмки не было имени и формата — субагентам среда не дала
// создать `REPORT.md`, оператор приёмки 21.11.2026 писал `RESULTS.txt`.
// Декабрь 2026: решение до кода, чек-лист ревью, независимость рецензии и
// раскладка действий — тоже общие разделы; роли кода и ревью держат ссылку.

const SHARED_DOC = 'docs/AGENT_ROLE_CONTRACTS.md';
const AGENTS_DIR = '.claude/agents';
const SKILLS_DIR = '.claude/skills';
// Тела `openspec-*` генерирует `openspec init`; руками их не правят
// (`scripts/sync-agent-skills.js` → VENDOR_OWNED_SKILLS), повторы в них — вендорные.
const VENDOR_OWNED_SKILL = /^openspec-/;
const BOARD = 'Статус на борде (WIP-видимость)';
const PLATFORM = 'Проверка по platform impact';
const IOS_LAYERS = 'Слои доказательств iOS';
const ACCEPTANCE_REPORT = 'Отчёт приёмки';
const DECISION = 'Решение до кода';
const REVIEW_CHECKLIST = 'Чек-лист ревью кода и архитектуры';
const REVIEW_INDEPENDENCE = 'Независимость рецензии';
const ACTION_LAYOUT = 'Раскладка действий на телефоне';

const EXECUTOR_ROLES = [
  'achievements-expert',
  'android-expert',
  'map-expert',
  'profile-expert',
  'quest-expert',
  'refactor-surgeon',
  'travel-expert',
];
const IOS_ROLES = ['ios-analyst', 'ios-architect', 'ios-designer', 'ios-expert', 'ios-reviewer'];
const ACCEPTANCE_ROLES = ['android-tester', 'board-reviewer', 'browser-reviewer', 'ios-tester'];
// Пишут код: блок решения появляется в отчёте до первой правки.
const DECISION_ROLES = [...EXECUTOR_ROLES, 'backend-expert', 'dev-loop', 'ios-expert'];
// Проверяют код: общий чек-лист и порядок чтения «сначала diff, потом пояснения».
const CODE_REVIEW_ROLES = ['code-review-gate', 'review-auditor'];
// Роль входит в несколько групп (`ios-expert`, `dev-loop`) — разделы складываются.
const ROLE_SECTIONS: Record<string, string[]> = {};
const requireSections = (roleNames: string[], sections: string[]): void => {
  for (const role of roleNames) ROLE_SECTIONS[role] = [...(ROLE_SECTIONS[role] ?? []), ...sections];
};
requireSections(EXECUTOR_ROLES, [BOARD, PLATFORM]);
requireSections(['dev-loop'], [PLATFORM]);
requireSections(IOS_ROLES, [IOS_LAYERS]);
requireSections(ACCEPTANCE_ROLES, [ACCEPTANCE_REPORT]);
requireSections(DECISION_ROLES, [DECISION]);
requireSections(CODE_REVIEW_ROLES, [REVIEW_CHECKLIST, REVIEW_INDEPENDENCE]);
// Read-only роли решения и рецензии, добавленные в декабре 2026.
requireSections(['web-architect'], [DECISION]);
requireSections(['design-reviewer'], [ACTION_LAYOUT, REVIEW_INDEPENDENCE]);
requireSections(['quest-reviewer'], [REVIEW_INDEPENDENCE]);
requireSections(['android-tester'], [ACTION_LAYOUT]);

const PLATFORM_SKILLS = [
  'android-native-audit',
  'android-qa-sweep',
  'metravel-achievements-audit',
  'metravel-design-audit',
  'metravel-design-system',
  'metravel-page-new',
  'metravel-screen-redesign',
  'metravel-travel-pdf',
  'review-architecture',
  'review-code',
  'review-performance',
  'sprint-review',
  'ticket-flow',
];

// Формулировки iOS-слоёв в ролях расходились по падежам, поэтому дословная
// сверка с таблицей документа их не ловит: это маркеры прежнего блока.
const LEGACY_IOS_MARKERS = [/физический iPhone обязателен для/u, /TestFlight build — единственн/u];

const MIN_SHARED_BLOCK = 80;
const MIN_SHARED_CELL = 60;
const MIN_REPEATED_BLOCK = 220;
const MIN_REPEATED_SECTION = 400;
const MIN_ROLES_FOR_REPEAT = 3;

const readProjectFile = (relativePath: string): string =>
  fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');

const normalize = (text: string): string => text.replace(/\s+/g, ' ').trim();

const stripFrontmatter = (markdown: string): string => markdown.replace(/^---\n[\s\S]*?\n---\n/, '');

/** Пункты списка с продолжением, абзацы и строки таблиц — по одному блоку. */
const blocksOf = (markdown: string): string[] => {
  const blocks: string[] = [];
  let current: string | null = null;
  const flush = () => {
    if (current !== null) blocks.push(normalize(current));
    current = null;
  };
  for (const line of stripFrontmatter(markdown).split('\n')) {
    if (/^\s*$/.test(line) || /^#/.test(line) || /^```/.test(line)) flush();
    else if (/^\s*([-*]|\d+\.)\s+/.test(line) || /^\s*\|/.test(line)) {
      flush();
      current = line;
    } else current = current === null ? line : `${current} ${line}`;
  }
  flush();
  return blocks;
};

const sectionsOf = (markdown: string): { title: string; body: string }[] =>
  stripFrontmatter(markdown)
    .split(/^## /m)
    .slice(1)
    .map((part) => {
      const lineEnd = part.indexOf('\n');
      return { title: part.slice(0, lineEnd).trim(), body: normalize(part.slice(lineEnd)) };
    });

/** Фрагменты общего документа, которые не должны появляться в роли дословно. */
const sharedFragments = (doc: string): string[] => {
  const fragments: string[] = [];
  for (const block of blocksOf(doc)) {
    if (block.startsWith('|')) {
      for (const cell of block.split('|').map((value) => value.trim())) {
        if (cell.length >= MIN_SHARED_CELL) fragments.push(cell);
      }
    } else if (block.length >= MIN_SHARED_BLOCK) fragments.push(block);
  }
  return fragments;
};

const copiedFragments = (doc: string, role: string): string[] => {
  const roleText = normalize(role);
  return sharedFragments(doc).filter((fragment) => roleText.includes(fragment));
};

const repeatedAcrossRoles = (
  roles: Record<string, string>,
  unitsOf: (markdown: string) => string[],
  minLength: number
): string[] => {
  const owners = new Map<string, Set<string>>();
  for (const [name, markdown] of Object.entries(roles)) {
    for (const unit of unitsOf(markdown)) {
      if (unit.length < minLength) continue;
      if (!owners.has(unit)) owners.set(unit, new Set());
      owners.get(unit)?.add(name);
    }
  }
  return [...owners]
    .filter(([, names]) => names.size >= MIN_ROLES_FOR_REPEAT)
    .map(([unit, names]) => `${[...names].sort().join(', ')}: ${unit.slice(0, 80)}…`);
};

/** Все `.md` каталога скилла: общий блок может лежать и в приложенном шаблоне, не только в SKILL.md. */
const markdownFilesOf = (relativeDir: string): string[] =>
  fs.readdirSync(path.join(process.cwd(), relativeDir), { withFileTypes: true }).flatMap((entry) => {
    const relativePath = `${relativeDir}/${entry.name}`;
    if (entry.isDirectory()) return markdownFilesOf(relativePath);
    return entry.name.endsWith('.md') ? [relativePath] : [];
  });

const hasPlatformSection = (markdown: string): boolean =>
  sectionsOf(markdown).some((section) => section.title.startsWith(PLATFORM));

describe('agent role shared blocks (#3277)', () => {
  const doc = readProjectFile(SHARED_DOC);
  const roles: Record<string, string> = Object.fromEntries(
    fs
      .readdirSync(path.join(process.cwd(), AGENTS_DIR))
      .filter((name) => name.endsWith('.md'))
      .map((name) => [name.replace(/\.md$/, ''), readProjectFile(`${AGENTS_DIR}/${name}`)])
  );

  it('keeps the shared sections in one classified document', () => {
    const titles = sectionsOf(doc).map((section) => section.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        BOARD,
        PLATFORM,
        IOS_LAYERS,
        ACCEPTANCE_REPORT,
        DECISION,
        REVIEW_CHECKLIST,
        REVIEW_INDEPENDENCE,
        ACTION_LAYOUT,
      ])
    );
    expect(readProjectFile('docs/INDEX.md')).toContain(`\`${SHARED_DOC}\``);
  });

  it('gives the acceptance report one file name and one format (#3472)', () => {
    const report = sectionsOf(doc).find((section) => section.title === ACCEPTANCE_REPORT)?.body ?? '';
    for (const role of ACCEPTANCE_ROLES) expect(report).toContain(`\`${role}\``);
    expect(report).toContain('RESULTS.txt');
    expect(report).toContain('Не `REPORT.md`');
    for (const part of ['**Файл:**', '**Шапка:**', '**Итог по карточкам:**', '**Шаги:**', '**Находки:**']) {
      expect(report).toContain(part);
    }
    // Роль называет то же имя файла, а не своё.
    for (const role of ACCEPTANCE_ROLES) expect(roles[role]).toContain('RESULTS.txt');
  });

  it('names every code-writing role in the pre-code decision section', () => {
    const decision = sectionsOf(doc).find((section) => section.title === DECISION)?.body ?? '';
    for (const role of DECISION_ROLES) expect(decision).toContain(`\`${role}\``);
  });

  it.each(Object.entries(ROLE_SECTIONS))('%s links to its shared sections', (role, sections) => {
    const text = normalize(roles[role] ?? '');
    expect(text).toContain(SHARED_DOC);
    for (const section of sections) expect(text).toContain(`«${section}»`);
  });

  it('does not copy a shared block back into a role', () => {
    const copies = Object.entries(roles).flatMap(([name, markdown]) => [
      ...copiedFragments(doc, markdown).map((fragment) => `${name}: ${fragment.slice(0, 80)}…`),
      ...LEGACY_IOS_MARKERS.filter((marker) => marker.test(normalize(markdown))).map(
        (marker) => `${name}: ${marker.source}`
      ),
    ]);
    expect(copies).toEqual([]);
  });

  it('does not repeat one long block or section across three or more roles', () => {
    expect(repeatedAcrossRoles(roles, blocksOf, MIN_REPEATED_BLOCK)).toEqual([]);
    expect(
      repeatedAcrossRoles(roles, (markdown) => sectionsOf(markdown).map((section) => section.body), MIN_REPEATED_SECTION)
    ).toEqual([]);
  });

  it('detects a pasted shared block, a legacy iOS bullet and a repeated block', () => {
    const boardBullet = blocksOf(doc).find((block) => block.includes('ДО первой правки кода')) ?? '';
    expect(boardBullet.length).toBeGreaterThanOrEqual(MIN_SHARED_BLOCK);
    const pasted = `---\nname: sample\n---\n\n## Борд\n\n${boardBullet}\n`;
    expect(copiedFragments(doc, pasted)).toEqual([boardBullet]);
    expect(copiedFragments(doc, '## Борд\n\nСвоя короткая ссылка на общий раздел.\n')).toEqual([]);

    const iosCell = sharedFragments(doc).find((fragment) => fragment.startsWith('camera/photo/HEIC')) ?? '';
    expect(copiedFragments(doc, `- физический iPhone: ${iosCell};\n`)).toEqual([iosCell]);
    expect(LEGACY_IOS_MARKERS.some((marker) => marker.test('- физический iPhone обязателен для camera'))).toBe(true);

    const local = `- ${'своё правило роли '.repeat(15)}\n`;
    const sample = { a: local, b: local, c: local };
    expect(repeatedAcrossRoles(sample, blocksOf, MIN_REPEATED_BLOCK)).toHaveLength(1);
    expect(repeatedAcrossRoles({ a: local, b: local }, blocksOf, MIN_REPEATED_BLOCK)).toEqual([]);
  });
});

describe('skill shared blocks (#3372)', () => {
  const doc = readProjectFile(SHARED_DOC);
  const skillNames = fs
    .readdirSync(path.join(process.cwd(), SKILLS_DIR), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !VENDOR_OWNED_SKILL.test(entry.name))
    .map((entry) => entry.name);
  const skillFiles: Record<string, string> = Object.fromEntries(
    skillNames
      .flatMap((name) => markdownFilesOf(`${SKILLS_DIR}/${name}`))
      .map((file) => [file.slice(SKILLS_DIR.length + 1), readProjectFile(file)])
  );

  it('reads the hand-written skills, vendor-owned ones excluded', () => {
    expect(skillNames.length).toBeGreaterThan(20);
    expect(Object.keys(skillFiles)).toEqual(expect.arrayContaining(PLATFORM_SKILLS.map((name) => `${name}/SKILL.md`)));
    expect(Object.keys(skillFiles).some((file) => VENDOR_OWNED_SKILL.test(file))).toBe(false);
  });

  it('names every skill that carries the platform impact section', () => {
    const withSection = Object.entries(skillFiles)
      .filter(([, markdown]) => hasPlatformSection(markdown))
      .map(([file]) => file.replace(/\/SKILL\.md$/, ''));
    expect(withSection.sort()).toEqual([...PLATFORM_SKILLS].sort());
  });

  it.each(PLATFORM_SKILLS)('%s links to the shared platform impact section', (name) => {
    const section = sectionsOf(skillFiles[`${name}/SKILL.md`] ?? '').find((item) => item.title.startsWith(PLATFORM));
    expect(section?.body).toContain(SHARED_DOC);
    expect(section?.body).toContain(`«${PLATFORM}»`);
  });

  it('does not copy a shared block back into a skill', () => {
    const copies = Object.entries(skillFiles).flatMap(([file, markdown]) =>
      copiedFragments(doc, markdown).map((fragment) => `${file}: ${fragment.slice(0, 80)}…`)
    );
    expect(copies).toEqual([]);
  });

  it('does not repeat one long block or section across three or more skills', () => {
    expect(repeatedAcrossRoles(skillFiles, blocksOf, MIN_REPEATED_BLOCK)).toEqual([]);
    expect(
      repeatedAcrossRoles(
        skillFiles,
        (markdown) => sectionsOf(markdown).map((section) => section.body),
        MIN_REPEATED_SECTION
      )
    ).toEqual([]);
  });

  it('detects the block these skills carried before #3372', () => {
    const legacy =
      'Platform impact и выбор проверок — `docs/TESTING.md` → «Risk-based validation and evidence reuse»\n' +
      '(responsive/UI — mobile web first, затем desktop; native QA — в `testing` для отличающейся реализации).\n' +
      'Parity мобильного вьюпорта и темизация через `useThemedColors()` — `docs/RULES.md` → «UI rules».\n';
    const skill = `---\nname: sample\n---\n\n## ${PLATFORM} (обязательное правило)\n\n${legacy}`;
    expect(repeatedAcrossRoles({ a: skill, b: skill, c: skill }, blocksOf, MIN_REPEATED_BLOCK)).toHaveLength(1);
    expect(hasPlatformSection(skill)).toBe(true);
    expect(sectionsOf(skill)[0].body).not.toContain(SHARED_DOC);
  });
});
