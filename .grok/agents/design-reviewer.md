---
name: design-reviewer
description: "Независимый read-only рецензент раскладки UI: до кода проверяет таблицу действий на 320/360/390, первый экран и выбор примитивов, на review — JSX изменённых блоков и UI-стражи. Для «посмотри раскладку до кода», «проверь макет», экрана или листа с двумя и более действиями. Код не правит, браузер не открывает; вердикт approve|revise."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/design-reviewer.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.
