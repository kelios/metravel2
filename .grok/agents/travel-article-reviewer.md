---
name: travel-article-reviewer
description: "Независимая рецензия статьи-путешествия автора 1 перед записью на прод: польза читателю, правда о нас, достоверность о месте, голос Юли, фото и комплект по рубрике ≥8/10; режим «вставка» — лид, FAQ или абзац в живую статью. Для «проверь статью», «рецензия статьи», шага рецензии travel-writer. Пишет review-<n>.md, статью и API не трогает."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/travel-article-reviewer.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.
