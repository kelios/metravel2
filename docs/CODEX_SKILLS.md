# Codex skills

Служебная карта project skills. Читать её при добавлении, удалении,
переименовании или аудите каталога; обычная задача выбирает skill из runtime
catalog по frontmatter `description`. Раздел «Соответствие рантаймов» нужен,
когда правило называет скилл или роль другого рантайма.

## Соответствие рантаймов

Одна обязанность — три способа её вызвать. Источник процедуры один; остальные
рантаймы читают его, а не держат копию.

- **Codex** вызывает `$metravel-<имя>` — `.codex/skills/metravel-<имя>/SKILL.md`. Роль
  Claude доступна ему адаптером `.codex/agents/<роль>.toml`, общий скилл Claude —
  зеркалом `.agents/skills/<скилл>/`.
- **Claude Code** вызывает роль через Agent tool (`.claude/agents/<роль>.md`) и скилл
  через Skill (`.claude/skills/<скилл>/`). `$metravel-<имя>` как Skill ему не виден: он
  читает файл `.codex/skills/metravel-<имя>/SKILL.md` по пути или берёт роль из той же
  строки таблицы.
- **Grok** получает роли из `.grok/agents/` (генерируются из `.claude/agents/`), скиллы —
  из `.agents/skills/`; детали — `docs/GROK.md`.
- **Copilot** субагентов не запускает: работает по `.github/copilot-instructions.md` и
  зеркалу `.github/skills/`.

| Обязанность | Codex | Claude Code и Grok |
| --- | --- | --- |
| Оркестрация и пайплайн карточки | `$metravel-codex-orchestrator`, `$metravel-agent-workflow` | основная сессия; скилл `ticket-flow`, команды `/ticket`, `/auto-dev` |
| Фича, багфикс, рефакторинг | `$metravel-feature-builder`, `$metravel-domain-router`, `$metravel-*-expert`, `$metravel-refactor-surgeon` | роли `travel-expert`, `map-expert`, `profile-expert`, `quest-expert`, `achievements-expert`, `refactor-surgeon`, `dev-loop`; команда `/bugfix` |
| Решение до кода, архитектура | `$metravel-system-architect` | роль `web-architect`; iPhone — `ios-architect`; сквозной аудит — скилл `review-architecture` |
| Раскладка и правила UI | `$metravel-ui-guardrails`, `$metravel-design-auditor`, `$metravel-i18n-guardrails` | роль `design-reviewer`; скиллы `metravel-screen-redesign`, `metravel-page-new`, `metravel-design-audit`, `metravel-design-system`, `review-uiux` |
| Ревью кода | `$metravel-code-reviewer`, `$metravel-security-reviewer` | роли `review-auditor` → `code-review-gate`; команда `/review-gate`; скиллы `review-code`, `review-security` |
| Тесты и стражи | `$metravel-test-writer`, `$metravel-test-runner`, `$metravel-e2e-runner`, `$metravel-quality-fixer`, `$metravel-release-checks` | роли `test-author`, `guard-enforcer`; команды `/check-fast`, `/preflight`, `/guard-all` |
| Приёмка web | `$metravel-browser-reviewer`, `$metravel-qa-agent`, `$metravel-sprint-reviewer` | роли `browser-reviewer`, `qa-ux-reviewer`, `board-reviewer`; скилл `sprint-review` |
| Android | `$metravel-android-developer`, `$metravel-mobile-tester`, `$metravel-android-portable-builder`, `$metravel-google-play-operator` | роли `android-expert`, `android-tester`, `android-publisher`; скиллы `android-qa-sweep`, `android-native-audit`, `android-release` |
| iPhone | `$metravel-ios-analyst`, `-architect`, `-designer`, `-developer`, `-reviewer`, `-tester`, `-release-operator` | роли `ios-analyst`, `ios-architect`, `ios-designer`, `ios-expert`, `ios-reviewer`, `ios-tester`, `ios-deployer`; скиллы `ios-qa-sweep`, `ios-device-qa`, `ios-release` |
| Борд | `$metravel-problem-memory` → `$metravel-task-contract` → `$metravel-ticket-board` | роли `problem-memory`, `ticket-board`; скилл `metravel-issue` |
| Backend | `$metravel-backend-diagnostician` | роли `backend-expert`, `backend-status-sync`; правила — `../metravel-backend/AGENTS.md` |
| Выкат и прод | `$metravel-devops-agent`, `$metravel-production-smoke` | роли `frontend-deployer`, `dev-deployer`, `prod-smoke`, `site-watcher`, `db-backup`, `prod-job-supervisor` |
| Статьи автора 1 | `$metravel-article-editor-agent`, `$metravel-seo-index-operator` | скилл `metravel-travel-article`; роли `travel-writer` → `travel-article-reviewer`, `metravel-seo-expert`, `index-doctor`, `stale-facts-detector` |
| Квесты: контент | `$metravel-quest-writer`, `$metravel-quest-editor`, `$metravel-quest-geo-verifier`, `$metravel-quest-playthrough-reviewer` | скиллы `metravel-quest`, `metravel-quest-finale`, `metravel-quest-geocheck`; роли `quest-editor`, `quest-geo-verifier`, `quest-reviewer`, `quest-translator`, `quest-friction-analyst` |
| Instagram, Pinterest | `$metravel-instagram-editor`, `$metravel-instagram-visuals` | команда `/instagram`; роли `instagram-planner`, `instagram-researcher`, `instagram-photo-editor`, `instagram-creator`, `instagram-text-editor`, `instagram-visual-qa`, `instagram-editor`; скилл `metravel-pinterest` |
| Фильмы и рилсы | зеркала `.agents/skills/metravel-travel-film`, `metravel-animated-reels` | те же скиллы; роли `film-screenwriter`, `film-narrator`, `film-reviewer`, `film-editor`, `reel-animator` |
| Рост, SEO, производительность | `$metravel-growth-analyst`, `$metravel-seo-index-operator`, `$metravel-performance-analyst` | роли `growth-analyst`, `seo-daily`, `topic-scout`, `competitor-watcher`; скиллы `metravel-seo-audit`, `review-performance` |
| Документы и промпты | `$metravel-docs-maintainer`, `$metravel-prompt-maintainer` | основная сессия по тем же `SKILL.md`, отдельной роли нет |

Обязанности нет в таблице — ищи её в «Семейства» ниже и в списке ролей Agent tool.
Новая роль или скилл добавляется строкой сюда в том же изменении, что и сам файл.

## Семейства

- Feature/domain: `feature-builder`, `domain-router`, `travel-expert`,
  `map-expert`, `profile-expert`, `achievements-expert`, `quest-expert`,
  `hook-builder`, `refactor-surgeon`.
- UI/content/assets: `ui-guardrails`, `i18n-guardrails`, `design-auditor`,
  `visual-asset-designer`, `child-quest-visuals`, `article-editor-agent`,
  `quest-writer`, `quest-editor`, `quest-geo-verifier`,
  `quest-playthrough-reviewer`, `instagram-editor`, `instagram-visuals`.
- Ready photo diaries: `travel-book-designer`, `travel-book-builder`.
- Validation/review: `test-runner`, `test-writer`, `e2e-runner`,
  `browser-reviewer`, `mobile-tester`, `qa-agent`, `quality-fixer`,
  `code-reviewer`, `security-reviewer`, `release-checks`,
  `production-smoke`, `performance-analyst`, `scenario-recorder`,
  `evidence-editor`.
- Platform/release: `android-developer`, `android-portable-builder`,
  `google-play-operator`, iOS analyst/architect/designer/developer/reviewer/
  tester/release-operator, `app-review-director`, `app-review-evidence`,
  `devops-agent`,
  `play-campaign-tester`.
- Planning/operations: `codex-orchestrator`, `agent-workflow`,
  `project-analyst`, `business-analyst`, `system-architect`,
  `growth-analyst`, `seo-index-operator`, OpenSpec skills.
- Board/backend/docs: `problem-memory`, `task-contract`, `ticket-board`,
  `sprint-reviewer`, `backend-diagnostician`, `docs-maintainer`,
  `prompt-maintainer`.
- Supervised local development: `local-apprentice`.
- Local LLM: `llm-training`, `llm-evaluation` — общие навыки: исходник лежит в
  `.claude/skills/metravel-llm-*` (виден Claude-сессиям через Skill), Codex и
  Grok читают зеркало `.agents/skills/` от `npm run sync:agent-skills` (#3269).
  В `.codex/skills/` их нет; роли `llm-trainer` и `llm-judge` ссылаются на
  исходник.

Все имена имеют prefix `$metravel-`, кроме vendor OpenSpec skills. Точные
triggers и ограничения принадлежат frontmatter/`SKILL.md`; не копируй их сюда.

## Machine-audited registry

Этот компактный registry проверяет `npm run audit:prompts`; workflow и triggers
из него не загружаются:

`$metravel-achievements-expert`, `$metravel-agent-workflow`,
`$metravel-android-developer`, `$metravel-android-portable-builder`,
`$metravel-app-review-director`, `$metravel-app-review-evidence`,
`$metravel-article-editor-agent`, `$metravel-backend-diagnostician`,
`$metravel-browser-reviewer`, `$metravel-business-analyst`,
`$metravel-child-quest-visuals`, `$metravel-code-reviewer`,
`$metravel-codex-orchestrator`, `$metravel-design-auditor`,
`$metravel-devops-agent`, `$metravel-docs-maintainer`,
`$metravel-domain-router`, `$metravel-e2e-runner`,
`$metravel-evidence-editor`,
`$metravel-feature-builder`, `$metravel-google-play-operator`,
`$metravel-growth-analyst`, `$metravel-hook-builder`,
`$metravel-i18n-guardrails`, `$metravel-instagram-editor`,
`$metravel-instagram-visuals`, `$metravel-ios-analyst`,
`$metravel-ios-architect`, `$metravel-ios-designer`,
`$metravel-ios-developer`, `$metravel-ios-release-operator`,
`$metravel-ios-reviewer`, `$metravel-ios-tester`, `$metravel-map-expert`,
`$metravel-llm-training`, `$metravel-llm-evaluation`, `$metravel-local-apprentice`,
`$metravel-mobile-tester`, `$metravel-performance-analyst`,
`$metravel-play-campaign-tester`, `$metravel-problem-memory`,
`$metravel-production-smoke`, `$metravel-profile-expert`,
`$metravel-project-analyst`, `$metravel-prompt-maintainer`, `$metravel-qa-agent`,
`$metravel-quality-fixer`, `$metravel-quest-editor`, `$metravel-quest-expert`,
`$metravel-quest-geo-verifier`, `$metravel-quest-playthrough-reviewer`,
`$metravel-quest-writer`, `$metravel-refactor-surgeon`,
`$metravel-release-checks`, `$metravel-security-reviewer`,
`$metravel-scenario-recorder`,
`$metravel-seo-index-operator`, `$metravel-sprint-reviewer`,
`$metravel-system-architect`, `$metravel-task-contract`,
`$metravel-test-runner`, `$metravel-test-writer`, `$metravel-ticket-board`,
`$metravel-travel-expert`, `$metravel-travel-book-designer`,
`$metravel-travel-book-builder`, `$metravel-ui-guardrails`,
`$metravel-visual-asset-designer`.

## Правила каталога

- Начинай с одного primary skill; добавляй только независимый conditional scope.
- Не создавай новый skill, если существующий можно уточнить без смешения ролей.
- Description держи коротким: capability + concrete trigger surfaces.
- Workflow хранится в body; project-wide contract — в canonical docs с exact
  heading, а не в каждом skill.
- `agents/openai.yaml` не дублирует body.
- `.claude/skills` — источник общих процедур; `.agents/skills` генерируется
  `npm run sync:agent-skills` (включая adapters `.claude/commands` →
  `source-command-*`). Правь источник, затем синхронизируй зеркало.
  `audit:prompts` проверяет метаданные и запускает оба генератора зеркал в режиме `--check`: сверяются состав, содержимое файлов и признак исполняемости. OpenSpec сохраняет
  vendor-различия адаптеров; это не дубли для механического удаления.
- `.github/skills/metravel-*` — зеркало для Copilot, маршрутизируемое по имени из
  `.github/copilot-instructions.md`. Источник правды — `.codex/skills/<имя>`,
  зеркало собирает `npm run sync:copilot-skills` побайтовой копией каталога;
  руками не править. Состав объявлен списком `MIRRORED_SKILLS` в
  `scripts/sync-copilot-skills.js` — снимок `metravel-*` без объявления гейт
  считает ошибкой, а не новым скиллом. Расхождение ловят
  `npm run sync:copilot-skills:check` (входит в `npm run lint`) и `audit:prompts`.
- `.claude/agents` — источник ролей; `.codex/agents/*.toml` — короткие adapters
  к matching `.claude/agents/<name>.md`, без отдельной копии role policy.
  `audit:prompts` проверяет delegation, metadata, существование источника и
  совпадение `description` адаптера с ролью. Описание адаптера руками не правят:
  после правки frontmatter роли —
  `node .codex/skills/metravel-prompt-maintainer/scripts/sync-codex-agent-descriptions.js`.
  `.grok/agents` генерируется через `node .grok/scripts/sync-agents.mjs` и
  сверяется без записи в `npm run audit:prompts`.
  Аудит также читает описания всех слэш-команд из `.claude/commands/`.
- Metadata-аудит не доказывает согласованность полномочий, окружений и стадий:
  эти контракты проверяются по каноническим документам при ревью промптов.
  В `audit:prompts` также входит ограниченный guard ссылок на
  `Validation selection gate` и известных blanket native-требований в действующих
  источниках; он не доказывает правильный выбор модели на произвольной задаче.
- После изменений: `npm run audit:prompts` и validator `skill-creator` для
  каждого затронутого skill.

`npm run audit:prompts` проверяет каталог, Grok-обёртки и контентные промпты
из индекса Git по их текущему содержимому. Новый prompt попадёт в эту проверку
после добавления в индекс. `npm run audit:prompts:local` отдельно проверяет
неотслеживаемые промпты из `docs/` и `assets/`, включая игнорируемые.
CI Smoke запускает Git-аудит и `npm run test:agent-tooling` без локальных материалов.
