---
name: travel-writer
description: "Для делегирования: статья-путешествие автора 1 целиком — новая из папки фото или строки плана года, правка живой (дневник, впечатления, советы, фото), приём article-edits.md. Триггеры: «отредактируй статью», «добавь впечатления», «распиши», «статья из фото». Рецензия — travel-article-reviewer; гостевые не правит; title/meta — metravel-seo-expert."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/travel-writer.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.
