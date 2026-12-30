// __tests__/achievements/badgeVisuals.test.ts
// Unit tests for components/achievements/badgeVisuals.ts

import {
  badgeMotif,
  categoryPalette,
  tierFrame,
  tierLabel,
  CATEGORY_PALETTES,
  TIER_FRAME,
  TIER_VISUALS,
} from '@/components/achievements/badgeVisuals'
import type { BadgeTier } from '@/api/achievements'

// badgeVisuals.ts only imports type-level things from @expo/vector-icons
// (FeatherName = keyof typeof Feather.glyphMap), so no runtime mock is needed.

// ── TIER_VISUALS completeness ──────────────────────────────────────────────────

describe('TIER_VISUALS', () => {
  const ALL_TIERS: BadgeTier[] = ['none', 'bronze', 'silver', 'gold', 'platinum', 'legendary']

  it('covers every BadgeTier', () => {
    for (const tier of ALL_TIERS) {
      expect(TIER_VISUALS[tier]).toBeDefined()
    }
  })

  it('every tier entry has ring, highlight, shade and label fields', () => {
    for (const tier of ALL_TIERS) {
      const v = TIER_VISUALS[tier]
      expect(typeof v.ring).toBe('string')
      expect(typeof v.highlight).toBe('string')
      expect(typeof v.shade).toBe('string')
      expect(typeof v.label).toBe('string')
    }
  })

  it('tier "none" has empty label', () => {
    expect(TIER_VISUALS.none.label).toBe('')
  })

  it('named tiers have non-empty Russian labels', () => {
    expect(TIER_VISUALS.bronze.label).toBe('Бронза')
    expect(TIER_VISUALS.silver.label).toBe('Серебро')
    expect(TIER_VISUALS.gold.label).toBe('Золото')
    expect(TIER_VISUALS.platinum.label).toBe('Платина')
    expect(TIER_VISUALS.legendary.label).toBe('Легенда')
  })

  it('ring colors are non-empty hex strings', () => {
    for (const tier of ALL_TIERS) {
      expect(TIER_VISUALS[tier].ring).toMatch(/^#[0-9A-Fa-f]{3,8}$/)
    }
  })
})

// ── tierLabel ──────────────────────────────────────────────────────────────────

describe('tierLabel', () => {
  it('returns empty string for "none"', () => {
    expect(tierLabel('none')).toBe('')
  })

  it('returns correct Russian label for each named tier', () => {
    expect(tierLabel('bronze')).toBe('Бронза')
    expect(tierLabel('silver')).toBe('Серебро')
    expect(tierLabel('gold')).toBe('Золото')
    expect(tierLabel('platinum')).toBe('Платина')
    expect(tierLabel('legendary')).toBe('Легенда')
  })
})

// ── tierFrame (тир кодируется сложностью рамки, не «блеском») ───────────────────

describe('tierFrame / TIER_FRAME', () => {
  const ALL_TIERS: BadgeTier[] = ['none', 'bronze', 'silver', 'gold', 'platinum', 'legendary']

  it('covers every BadgeTier', () => {
    for (const tier of ALL_TIERS) {
      expect(TIER_FRAME[tier]).toBeDefined()
    }
  })

  it('encodes tier progression: bronze plain → legendary rays', () => {
    expect(tierFrame('bronze')).toBe('plain')
    expect(tierFrame('silver')).toBe('double')
    expect(tierFrame('gold')).toBe('laurel')
    expect(tierFrame('platinum')).toBe('ornate')
    expect(tierFrame('legendary')).toBe('rays')
  })

  it('"none" falls back to the simplest frame', () => {
    expect(tierFrame('none')).toBe('plain')
  })
})

// ── categoryPalette (бумага + линия) ───────────────────────────────────────────

describe('categoryPalette', () => {
  it('returns paper + line hex for known category', () => {
    const p = categoryPalette('geo')
    expect(p.paper).toMatch(/^#[0-9A-Fa-f]{6}$/)
    expect(p.line).toMatch(/^#[0-9A-Fa-f]{6}$/)
  })

  it('falls back to "other" palette for unknown category', () => {
    expect(categoryPalette('does-not-exist')).toBe(CATEGORY_PALETTES.other)
  })
})

// ── badgeMotif (мотив эмблемы) ─────────────────────────────────────────────────

describe('badgeMotif', () => {
  it('distinguishes author and campaign medals without a badge image', () => {
    expect(badgeMotif('onboarding', 'first-travel')).toBe('quill')
    expect(badgeMotif('author', 'belarus-map-contributor')).toBe('heart-pin')
  })
  // Slug-хинты приоритетнее категории
  it('hiker → mountain', () => {
    expect(badgeMotif('theme', 'hiker-bronze')).toBe('mountain')
  })
  it('cyclist → bicycle', () => {
    expect(badgeMotif('theme', 'cyclist-bronze')).toBe('bicycle')
  })
  it('roadtripper / car → car', () => {
    expect(badgeMotif('theme', 'roadtripper-gold')).toBe('car')
    expect(badgeMotif('theme', 'auto-trip')).toBe('car')
  })
  it('water-traveler → wave', () => {
    expect(badgeMotif('theme', 'water-traveler')).toBe('wave')
  })
  it('значки игр (#4438): своя категория', () => {
    for (const slug of ['games-five-completed', 'games-passport-stamps', 'games-three-formats']) {
      expect(badgeMotif('games', slug)).toBe('route')
    }
    expect(categoryPalette('games')).not.toEqual(categoryPalette('other'))
  })

  it('quest-city-series → city, quest-two-regions → globe, не общий квестовый flag (#3241)', () => {
    expect(badgeMotif('quests', 'quest-city-series')).toBe('city')
    expect(badgeMotif('geo', 'quest-two-regions')).toBe('globe')
  })
  it('quest-pioneer → footprint, а не общий квестовый flag (#1635)', () => {
    // Первопроходец — единственный квест-значок за редкость, а не за счёт
    // пройденных: флагом он был бы неотличим от `quest-legend`.
    expect(badgeMotif('quests', 'quest-pioneer')).toBe('footprint')
    expect(badgeMotif('quests', 'quest-legend')).toBe('flag')
  })
  it('city-explorer → city', () => {
    expect(badgeMotif('theme', 'city-explorer')).toBe('city')
  })
  it('quest slug → flag', () => {
    expect(badgeMotif('quests', 'quest-novice')).toBe('flag')
  })
  it('route/map slug → route (when no earlier hint matches)', () => {
    expect(badgeMotif('geo', 'route-master')).toBe('route')
  })
  it('countries/world → globe', () => {
    expect(badgeMotif('geo', 'world-citizen')).toBe('globe')
    expect(badgeMotif('geo', 'two-countries')).toBe('globe')
  })
  it('author/writer → quill', () => {
    expect(badgeMotif('writer', 'author-silver')).toBe('quill')
  })
  it('book slug → book', () => {
    expect(badgeMotif('writer', 'open-book')).toBe('book')
  })
  it('profile slug → profile', () => {
    expect(badgeMotif('onboarding', 'profile-ready')).toBe('profile')
  })
  it('welcome/start → star', () => {
    expect(badgeMotif('onboarding', 'welcome')).toBe('star')
  })
  it('first-steps → footprint', () => {
    expect(badgeMotif('onboarding', 'first-steps')).toBe('footprint')
  })
  it('social heart keywords → heart', () => {
    expect(badgeMotif('social', 'crowd-favorite')).toBe('heart')
    expect(badgeMotif('social', 'idol')).toBe('heart')
  })
  it('monthly slug → calendar', () => {
    expect(badgeMotif('monthly', 'active-month')).toBe('calendar')
  })

  // Category fallback
  it('falls back to category motif when no slug hint matches', () => {
    expect(badgeMotif('theme', 'mystery-theme')).toBe('mountain')
    expect(badgeMotif('quests', 'mystery')).toBe('flag')
    expect(badgeMotif('community', 'mystery')).toBe('heart')
    expect(badgeMotif('unknown', 'mystery')).toBe('laurel')
  })

  it('is case-insensitive', () => {
    expect(badgeMotif('theme', 'HIKER')).toBe('mountain')
  })
})
