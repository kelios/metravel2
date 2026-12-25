#!/usr/bin/env node
/**
 * agent-channel — показывает сессии непрочитанные сообщения из общего канала агентов
 * (`scripts/agent-channel.js`) в начале сессии, с каждым запросом владельца и по ходу
 * длинной работы (после команд оболочки, сеть — не чаще раза в три минуты на машину).
 *
 * Субагент делит id сессии с родителем: чтение из него сдвинуло бы курсор, и основная
 * сессия сообщения не увидела бы, поэтому в субагенте хук молчит.
 *
 * Канал — удобство, а не гейт: нет сети, бэкенда или самого скрипта — тихий выход 0.
 */

import { readFileSync } from 'node:fs';

const MAX_AGE_MS = { SessionStart: 30_000, UserPromptSubmit: 30_000, PostToolUse: 180_000 };
const TIMEOUT_MS = 3_000;

try {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const event = input.hook_event_name;
  if (MAX_AGE_MS[event] && input.session_id && !input.agent_id) {
    const { default: channel } = await import('../../scripts/agent-channel.js');
    const { text, commit } = channel.pendingForHook({
      session: input.session_id,
      runtime: process.env.AGENT_CHANNEL_RUNTIME || 'claude',
      maxAgeMs: MAX_AGE_MS[event],
      timeout: TIMEOUT_MS,
    });
    if (text) process.stdout.write(`${JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } })}\n`);
    commit();
  }
} catch {
  // Сообщения останутся непрочитанными и придут при следующем вызове.
}
