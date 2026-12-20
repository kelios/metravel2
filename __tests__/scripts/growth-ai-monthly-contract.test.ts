import fs from 'fs'
import path from 'path'

const read = (file: string) => fs.readFileSync(path.resolve(process.cwd(), file), 'utf8')

describe('monthly growth AI slice (#4367)', () => {
  const role = read('.claude/agents/growth-analyst.md')
  const plan = read('docs/GROWTH_PLAN.md')
  const monthly = plan.split(/^## Monthly review\s*$/m)[1]?.split(/^## /m)[0] ?? ''
  const ai = monthly.split(/^### AI-срез \(#4367\)\s*$/m)[1] ?? ''

  it('requires the section for monthly review only', () => {
    expect(ai).not.toBe('')
    expect(role.match(/#ai-срез-4367/g)).toHaveLength(1)
    const weekly = role.split(/^## Еженедельный «Дайджест роста»\s*$/m)[1]?.split(/^## /m)[0] ?? ''
    expect(weekly).not.toBe('')
    expect(weekly).not.toContain('AI-срез')
  })

  it('keeps comparable windows, bounded aggregates and absence distinct from zero', () => {
    for (const token of [
      'два завершённых календарных месяца', 'часовой пояс', 'Алиса AI', 'Яндекс Метрика',
      'chatgpt.com', 'perplexity.ai', 'alice.yandex.ru', 'duck.ai', 'sessionMedium',
      'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'ClaudeBot', 'GPTBot',
      'не выгружай IP', 'Bing Webmaster', '#4359', '«нет', 'не ноль', 'нижнюю оценку',
    ]) expect(ai).toContain(token)
  })
})
