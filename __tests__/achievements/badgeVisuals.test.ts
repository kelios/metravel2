// __tests__/achievements/badgeVisuals.test.ts
// Unit tests for components/achievements/badgeVisuals.ts

import {
  badgeIcon,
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

// ── badgeIcon ──────────────────────────────────────────────────────────────────

describe('badgeIcon', () => {
  // Slug keyword overrides

  it('returns "compass" for hiker slug (hik keyword)', () => {
    expect(badgeIcon('theme', 'hiker-bronze')).toBe('compass')
  })

  it('returns "compass" for trek keyword in slug', () => {
    expect(badgeIcon('theme', 'nordic-trek-gold')).toBe('compass')
  })

  it('returns "navigation" for cycl keyword (cyclist)', () => {
    expect(badgeIcon('theme', 'cyclist-bronze')).toBe('navigation')
  })

  it('returns "navigation" for bike keyword', () => {
    expect(badgeIcon('theme', 'mountain-bike')).toBe('navigation')
  })

  it('returns "navigation" for Cyrillic вело keyword', () => {
    expect(badgeIcon('theme', 'велопутешественник')).toBe('navigation')
  })

  it('returns "map" for auto keyword', () => {
    expect(badgeIcon('theme', 'auto-trip')).toBe('map')
  })

  it('returns "map" for car keyword', () => {
    expect(badgeIcon('theme', 'car-adventure')).toBe('map')
  })

  it('returns "anchor" for water keyword', () => {
    expect(badgeIcon('theme', 'water-sports')).toBe('anchor')
  })

  it('returns "anchor" for Cyrillic вод keyword', () => {
    // Note: slug must not contain "поход" (matched by hiker rule first)
    expect(badgeIcon('theme', 'водный-спорт')).toBe('anchor')
  })

  it('returns "map-pin" for city keyword', () => {
    expect(badgeIcon('theme', 'city-explorer')).toBe('map-pin')
  })

  it('returns "map-pin" for urban keyword', () => {
    expect(badgeIcon('theme', 'urban-quest')).toBe('map-pin')
  })

  it('returns "flag" for quest keyword in slug', () => {
    expect(badgeIcon('onboarding', 'quest-novice')).toBe('flag')
  })

  it('returns "heart" for like keyword', () => {
    expect(badgeIcon('social', 'like-collector')).toBe('heart')
  })

  it('returns "heart" for favorite keyword', () => {
    expect(badgeIcon('social', 'favorite-50')).toBe('heart')
  })

  it('returns "users" for subscrib keyword', () => {
    expect(badgeIcon('social', 'subscriber-silver')).toBe('users')
  })

  it('returns "globe" for countr keyword', () => {
    expect(badgeIcon('geo', 'country-hunter')).toBe('globe')
  })

  it('returns "globe" for world keyword', () => {
    expect(badgeIcon('geo', 'world-citizen')).toBe('globe')
  })

  it('returns "user-check" for profile keyword', () => {
    expect(badgeIcon('onboarding', 'profile-ready')).toBe('user-check')
  })

  // Category fallback (when no slug keyword matches)

  it('falls back to category icon for "onboarding" (star)', () => {
    expect(badgeIcon('onboarding', 'welcome')).toBe('star')
  })

  it('falls back to category icon for "writer" (edit-3)', () => {
    expect(badgeIcon('writer', 'first-steps')).toBe('edit-3')
  })

  it('falls back to category icon for "theme" (compass)', () => {
    expect(badgeIcon('theme', 'something-else')).toBe('compass')
  })

  it('falls back to category icon for "quests" (flag)', () => {
    expect(badgeIcon('quests', 'quest-master')).toBe('flag')
  })

  it('falls back to category icon for "social" (heart)', () => {
    expect(badgeIcon('social', 'crowd-favorite')).toBe('heart')
  })

  it('falls back to category icon for "geo" (globe)', () => {
    expect(badgeIcon('geo', 'world-explorer')).toBe('globe')
  })

  it('falls back to category icon for "monthly" (trending-up)', () => {
    expect(badgeIcon('monthly', 'jan-2026')).toBe('trending-up')
  })

  it('falls back to category icon for "other" (award)', () => {
    expect(badgeIcon('other', 'generic-badge')).toBe('award')
  })

  it('falls back to "award" for unknown category', () => {
    expect(badgeIcon('unknown_category', 'some-badge')).toBe('award')
  })

  it('slug keyword takes priority over category', () => {
    // "hik" slug keyword overrides "social" category (which would be "heart")
    expect(badgeIcon('social', 'hiker-social')).toBe('compass')
  })

  it('is case-insensitive for slug keywords', () => {
    expect(badgeIcon('theme', 'HIKER-Bronze')).toBe('compass')
    expect(badgeIcon('theme', 'Cycl-trip')).toBe('navigation')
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
  it('значки игр (#4438): своя категория, штампы — метка, форматы — сетка', () => {
    expect(badgeIcon('games', 'games-five-completed')).toBe('play-circle')
    expect(badgeIcon('games', 'games-passport-stamps')).toBe('map-pin')
    expect(badgeIcon('games', 'games-three-formats')).toBe('grid')
    for (const slug of ['games-five-completed', 'games-passport-stamps', 'games-three-formats']) {
      expect(badgeMotif('games', slug)).toBe('route')
    }
    expect(categoryPalette('games')).not.toEqual(categoryPalette('other'))
  })

  it('quest-city-series → city, quest-two-regions → globe, не общий квестовый flag (#3241)', () => {
    expect(badgeMotif('quests', 'quest-city-series')).toBe('city')
    expect(badgeMotif('geo', 'quest-two-regions')).toBe('globe')
    expect(badgeIcon('quests', 'quest-city-series')).toBe('map-pin')
    expect(badgeIcon('geo', 'quest-two-regions')).toBe('globe')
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
