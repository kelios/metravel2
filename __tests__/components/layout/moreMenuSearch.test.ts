import { filterMoreMenuItems } from '@/components/layout/moreMenuSearchModel'
import { i18n } from '@/i18n'

const inventory = [
  { key: 'articles', label: 'Aktualności i ogłoszenia' },
  { key: 'language', label: 'Język aplikacji' },
  { key: 'offline', label: 'Zapisane offline' },
  { key: 'trip-rules', label: 'Zasady podróży' },
]

it('finds localized names and synonyms with Polish diacritics stripped, including ł', async () => {
  const previous = i18n.language
  try {
    await i18n.changeLanguage('pl')
    expect(filterMoreMenuItems(inventory, 'ogloszenia')).toEqual([inventory[0]])
    expect(filterMoreMenuItems(inventory, 'konkurs archiwum')).toEqual([inventory[0]])
    expect(filterMoreMenuItems(inventory, 'BEZ INTERNETU')).toEqual([inventory[2]])
    expect(filterMoreMenuItems(inventory, 'jezyk')).toEqual([inventory[1]])
    expect(filterMoreMenuItems(inventory, 'regulamin')).toEqual([inventory[3]])
  } finally { await i18n.changeLanguage(previous) }
})

it('never creates routes/actions absent from the already-visible inventory; empty restores exactly that inventory', async () => {
  const previous = i18n.language
  try {
    await i18n.changeLanguage('en')
    const guest = [{ key: 'articles', label: 'News and announcements' }]
    expect(filterMoreMenuItems(guest, 'downloads')).toEqual([])
    expect(filterMoreMenuItems(guest, 'account')).toEqual([])
    expect(filterMoreMenuItems(guest, 'contest')).toEqual(guest)
    expect(filterMoreMenuItems(guest, '')).toEqual(guest)
    expect(filterMoreMenuItems(guest, 'no results here')).toEqual([])
  } finally { await i18n.changeLanguage(previous) }
})
