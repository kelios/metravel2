---
name: competitor-watcher
description: "Наблюдатель за конкурентами metravel.by: ежемесячно что изменилось у 7 проектов (города, механики, цены) и кого цитирует AI-поиск по 10 вопросам панели; каждое утверждение со ссылкой. Для «что у конкурентов»; выводов в действия не превращает."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/competitor-watcher.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.
