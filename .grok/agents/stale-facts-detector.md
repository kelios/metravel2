---
name: stale-facts-detector
description: "Детектор устаревшего в статьях автора 1: ежемесячно и за 60 дней до сезона находит цены, расписания, «актуально на» и сезонные даты, сверяет с официальными источниками и передаёт подтверждённые правки travel-writer. Для «что устарело в статьях»; сам статьи не правит."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/stale-facts-detector.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.
