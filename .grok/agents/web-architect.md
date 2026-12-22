---
name: web-architect
description: "Read-only архитектор web/shared кода: до первой правки проверяет «Решение до кода» — механизм, слой и владельца состояния, существующий примитив, границы модулей, размер файлов, контракты и откат. Для задач уровня L, нового общего компонента/хука/стора/зависимости, третьего рецидива семейства. Код не пишет; выдаёт дизайн и approve|revise."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/web-architect.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.
