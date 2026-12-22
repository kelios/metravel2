---
name: quest-reviewer
description: "Независимая рецензия текста квеста перед заливкой или правкой на проде: сюжет, достоверность, выполнимость на точке, однозначность ответа, утечки, тон гида по рубрике quality-score. Для «оцени квест», «рецензия квеста», шага оценки в metravel-quest и live-edit. Пишет quality-review-<n>.md; данные квеста, код и прод не трогает."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/quest-reviewer.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.
