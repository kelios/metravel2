import { i18n, translate } from '@/i18n'
import { resources } from '@/i18n/resources'
import { DEFAULT_BOOK_SETTINGS, type ChecklistSection } from '@/types/bookSettings'
import { getThemeConfig } from '@/services/pdf-export/themes/PdfThemeConfig'
import { escapeHtml } from '@/services/pdf-export/utils/htmlUtils'
import { CHECKLIST_SECTION_METADATA, renderChecklistPageSection } from '@/services/pdf-export/generators/v2/runtime/pdfSectionRenderers'

const sections = ['clothing', 'food', 'electronics', 'documents', 'medicine'] as const
const render = (checklistSections: ChecklistSection[]) => renderChecklistPageSection({
  settings: { ...DEFAULT_BOOK_SETTINGS, includeChecklists: true, checklistSections },
  pageNumber: 8,
  theme: getThemeConfig('minimal'),
  escapeHtml,
  buildRunningHeader: () => '',
})

describe('checklist section registry #5260', () => {
  afterEach(async () => { await i18n.changeLanguage('ru') })
  it.each(['ru', 'be', 'uk', 'pl', 'en'] as const)('renders the exact localized items and template metadata in %s', async (locale) => {
    await i18n.changeLanguage(locale)
    expect(Object.keys(CHECKLIST_SECTION_METADATA)).toEqual([...sections])
    const selected = ['medicine', 'clothing', 'documents'] as const
    const html = render([...selected])!
    let previous = -1
    for (const section of sections) {
      const row = CHECKLIST_SECTION_METADATA[section]
      const label = resources[locale].export[`components.export.checklist.${section}.label`]
      const items = resources[locale].export[`services.pdfExport.checklist.${section}.items`]
      expect(label.trim()).not.toBe('')
      expect(translate(row.labelKey)).toBe(label)
      expect(translate(row.itemKey)).toBe(items)
      expect(items.split('|')).toHaveLength(5)
      expect(items.split('|').every(item => item.length > 0 && item.trim() === item)).toBe(true)
      const single = render([section])!
      expect(single).toContain(label)
      expect(single).toContain(row.icon)
      expect(single).toContain(`background: ${row.tint};`)
      expect(single).not.toContain(row.labelKey)
      expect(single).not.toContain(row.itemKey)
      for (const item of items.split('|')) expect(single).toContain(`<span>${escapeHtml(item)}</span>`)
      if (!(selected as readonly ChecklistSection[]).includes(section)) expect(html).not.toContain(row.icon)
    }
    for (const section of selected) {
      const pos = html.indexOf(CHECKLIST_SECTION_METADATA[section].icon)
      expect(pos).toBeGreaterThan(previous)
      previous = pos
    }
    expect(render([])).toBeNull()
    expect(render(['unknown' as ChecklistSection])).toBeNull()
  })
})
