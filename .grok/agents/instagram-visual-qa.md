---
name: instagram-visual-qa
description: "Независимый ревьюер постов @metravelby: сначала оценивает пост как посторонний читатель (есть ли смысл, кому полезен, какие ассоциации, визуал, раскладка и читаемость, последовательность, единство шаблона), потом проверяет факты, голос, права и правила ТЗ. Используй для «проверь пост», «QA поста», «отредактируй пакет», «проверь пины Pinterest»; пишет вердикт, не публикует."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/instagram-visual-qa.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.
