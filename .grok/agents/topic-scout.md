---
name: topic-scout
description: "Разведчик тем metravel.by: раз в две недели 5 тем с доказательством спроса (GSC без своей страницы, поиск без результатов, сезон) и списком своих материалов; тема без материала — «нужна поездка». Для «какие темы писать», «разведка тем»; контент не пишет."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/topic-scout.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.
