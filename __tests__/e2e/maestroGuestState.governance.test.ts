import fs from 'node:fs'
import path from 'node:path'

const MAESTRO_DIR = path.resolve(__dirname, '../../e2e/maestro')
const GUEST_PROMPT_ID = 'guest-account-prompt-login'

// Копирайт гостевого состояния менялся (#2898: «Войдите в аккаунт» -> «Ваш профиль»),
// поэтому Maestro-флоу проверяют гостя по testID, а не по тексту.
const STALE_GUEST_COPY = ['Войдите в аккаунт', 'Ваш профиль']

describe('maestro guest-state assertions', () => {
  const flows = fs.readdirSync(MAESTRO_DIR).filter((f) => f.endsWith('.yaml'))

  it.each(flows)('%s does not assert guest state by localized copy', (flow) => {
    const lines = fs
      .readFileSync(path.join(MAESTRO_DIR, flow), 'utf8')
      .split('\n')
      .filter((line) => !line.trim().startsWith('#'))
    const hits = lines.filter((line) => STALE_GUEST_COPY.some((copy) => line.includes(copy)))
    expect(hits).toEqual([])
  })

  it('profile guest flows use the stable guest prompt id that the component renders', () => {
    const prompt = fs.readFileSync(path.resolve(__dirname, '../../components/auth/GuestAccountPrompt.tsx'), 'utf8')
    expect(prompt).toContain("testID = 'guest-account-prompt'")
    expect(prompt).toContain('`${testID}-login`')
    const consent = fs.readFileSync(path.join(MAESTRO_DIR, 'auth-consent-entry.yaml'), 'utf8')
    expect(consent).toContain(GUEST_PROMPT_ID)
  })
})
