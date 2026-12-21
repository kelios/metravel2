import fs from 'fs'
import path from 'path'

// #4357: the global «cards don't overflow» rule matched any `travel…` testID,
// so a centred modal sheet with such an id lost its own max-width and stretched
// to the viewport. Modal dialogs are excluded; ordinary travel cards are still capped.
describe('global travel max-width rule', () => {
  const css = fs.readFileSync(path.join(process.cwd(), 'app/global.css'), 'utf8')

  it('caps travel cards but leaves modal dialogs their own width', () => {
    expect(css).toContain('[data-testid*="travel"]:not([aria-modal="true"]),')
    expect(css).not.toMatch(/\[data-testid\*="travel"\],/)
  })
})
