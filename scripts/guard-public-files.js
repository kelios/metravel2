#!/usr/bin/env node

const fs = require('fs')
const path = require('path')

// Exact public/ paths, including files copied by Expo itself. No directory
// wildcards: a new file must be reviewed even inside an existing asset folder.
// When adding/removing public assets, update this registry in the same change.
const PUBLIC_FILES = Object.freeze({
  '.well-known/assetlinks.json': 'Android App Links verification',
  '.well-known/security.txt': 'RFC 9116 security contact; Expires is held 60+ days ahead by __tests__/scripts/security-txt.test.ts (#3661)',
  'apple-touch-icon.png': 'Browser touch icon',
  'assets/data/advent/2026.be.json': 'Advent 2026 door content, Belarusian overlay; web loads it at runtime instead of a JS chunk (#3487)',
  'assets/data/advent/2026.en.json': 'Advent 2026 door content, English overlay (#3487)',
  'assets/data/advent/2026.pl.json': 'Advent 2026 door content, Polish overlay (#3487)',
  'assets/data/advent/2026.uk.json': 'Advent 2026 door content, Ukrainian overlay (#3487)',
  'assets/data/ai-similar.json': 'Precomputed semantic neighbours for the "similar articles" blocks (#3292, npm run ai:similar:build)',
  'assets/data/lasy-zanocuj.json': 'Polish forest camping map data',
  'assets/data/world-trails-osm-LICENSE.txt': 'ODbL 1.0 terms and attribution for the world hiking trails OSM layer (#3357)',
  'assets/data/world-trails-osm.jsonl': 'World hiking trails: fields derived from OpenStreetMap, published as an ODbL derivative database (#3357, WORLD_OSM_LAYER_PUBLIC_PATH)',
  'assets/icons/apple-touch-icon-180x180.png': 'PWA touch icon',
  'assets/icons/end.ico': 'Route end marker',
  'assets/icons/logo_yellow.ico': 'Legacy logo icon asset',
  'assets/icons/logo_yellow.png': 'Logo asset',
  'assets/icons/logo_yellow_192x192.png': 'PWA icon',
  'assets/icons/logo_yellow_512x512.png': 'PWA icon',
  'assets/icons/logo_yellow_60x60.png': 'Small logo asset',
  'assets/icons/marker.ico': 'Map marker',
  'assets/icons/start.ico': 'Route start marker',
  'assets/icons/user_location.ico': 'User location marker',
  'assets/images/app-store-android-qr.svg': 'Local Android Google Play store QR on desktop app download page (#4638)',
  'assets/images/app-store-ios-qr.svg': 'Local iOS App Store QR on desktop app download page (#4638)',
  'assets/images/advent-titles/christmas.webp': 'Illustrated Christmas postcard for the advent calendar',
  'assets/images/advent-titles/fortune.webp': 'Illustrated winter fortune postcard for the advent calendar',
  'assets/images/advent-titles/departure.webp': 'Advent traveller title postcard, departure tier',
  'assets/images/advent-titles/lanterns.webp': 'Advent traveller title postcard, curious traveller tier',
  'assets/images/advent-titles/rail.webp': 'Advent traveller title postcard, road legend tier',
  'assets/images/advent-titles/trail.webp': 'Advent traveller title postcard, experienced traveller tier',
  'assets/images/open-book-bg-dark.jpg': 'Dark book background, JPEG variant',
  'assets/images/open-book-bg-dark.webp': 'Dark book background, WebP variant',
  'assets/images/open-book-bg.png': 'Book background, PNG variant',
  'assets/images/open-book-bg.webp': 'Book background, WebP variant',
  'assets/images/place-contributions/domzheritsy-ai-v1-rights.txt': 'Rights and provenance note for the original Domzheritsy illustration',
  'assets/images/place-contributions/domzheritsy-ai-v1.webp': 'Black-and-white AI illustration for the Domzheritsy invitation',
  'assets/images/place-contributions/kamenets-ai-v1.webp': 'Black-and-white AI illustration for the Kamyanyets Tower invitation (#3116)',
  'assets/images/place-contributions/kamenyuki-ai-v1.webp': 'Black-and-white AI illustration for the Kamyanyuki nature museum invitation (#3116)',
  'assets/images/place-contributions/khatyn-ai-v1.webp': 'Black-and-white AI illustration for the Khatyn memorial invitation (#3116)',
  'assets/images/place-contributions/kobrin-ai-v1.webp': 'Black-and-white AI illustration for the Kobrin Suvorov House invitation (#3116)',
  'assets/images/place-contributions/krichev-ai-v1.webp': 'Black-and-white AI illustration for the Krichev invitation',
  'assets/images/place-contributions/pinsk-ai-v1.webp': 'Black-and-white AI illustration for the Pinsk Jesuit Collegium invitation (#3116)',
  'assets/images/place-contributions/slutsk-ai-v1.webp': 'Black-and-white AI illustration for the Slutsk belts museum invitation (#3116)',
  'assets/images/place-contributions/svityaz-ai-v1.webp': 'Black-and-white AI illustration for the Lake Svityaz invitation',
  'assets/images/place-contributions/synkovichi-ai-v1.webp': 'Black-and-white AI illustration for the Synkavichy invitation',
  'assets/images/place-contributions/turov-ai-v1.webp': 'Black-and-white AI illustration for the Turov Castle Hill invitation (#3116)',
  'assets/images/place-contributions/vetka-ai-v1.webp': 'Black-and-white AI illustration for the Vetka invitation',
  'assets/images/place-contributions/zalesie-ai-v1.webp': 'Black-and-white AI illustration for the Zalesie invitation',
  'assets/images/place-contributions/zdravnevo-ai-v1.webp': 'Black-and-white AI illustration for the Zdravnevo invitation',
  'assets/images/place-contributions/zhilichi-ai-v1.webp': 'Black-and-white AI illustration for the Zhylіchy invitation',
  'assets/images/place-contributions/zhirovichi-ai-v1.webp': 'Black-and-white AI illustration for the Zhyrovichy monastery invitation (#3116)',
  'BingSiteAuth.xml': 'Bing Webmaster Tools site ownership verification (#4359)',
  'eb1c0d4b6f120c68a79525b7fe86581b.txt': 'External site ownership verification',
  'favicon-16x16.png': 'Browser favicon',
  'favicon-32x32.png': 'Browser favicon',
  'favicon.ico': 'Browser favicon',
  'game-passport/be.pdf': 'Blank A5 traveller passport, be (#4291)',
  'game-passport/en.pdf': 'Blank A5 traveller passport, en (#4291)',
  'game-passport/pl.pdf': 'Blank A5 traveller passport, pl (#4291)',
  'game-passport/ru.pdf': 'Blank A5 traveller passport, ru (#4291)',
  'game-passport/uk.pdf': 'Blank A5 traveller passport, uk (#4291)',
  'icon.svg': 'SVG app icon',
  'manifest.json': 'Web app manifest',
  'map-share-v2/receiver.html': 'Isolated mode-specific route preview with pinned CSP (#4518)',
  'map-share-v1/receiver.html': 'Isolated walking route preview with pinned CSP (#4050)',
  'og-default.png': 'Default social preview',
  'og-home.jpg': 'Home social preview',
  'og-map.png': 'Map social preview',
  'og/default.png': 'Default 1200x630 social preview for pages without their own cover (scripts/generate-web-brand-icons.py)',
  'og/advent.jpg': 'Advent social preview, 1200x630 crop of assets/advent/2026/winter-house.webp',
  'og/quests.jpg': 'Quests social preview',
  'llms.txt': 'Public Markdown index of MeTravel content hubs',
  'quill.snow.css': 'Editor stylesheet',
  'robots.txt': 'Crawler directives',
  'static/quests/quest-default-cover.svg': 'Quest fallback cover',
  'travel-hero-preload-v2.js': 'Active travel hero preload script',
  'trips/fallbacks/trip-fallback-autumn.jpg': 'Autumn trip fallback cover',
  'trips/fallbacks/trip-fallback-spring.jpg': 'Spring trip fallback cover',
  'trips/fallbacks/trip-fallback-summer.jpg': 'Summer trip fallback cover',
  'trips/fallbacks/trip-fallback-winter.jpg': 'Winter trip fallback cover',
  'vendor/MarkerCluster.css': 'Map clustering stylesheet',
  'vendor/leaflet.css': 'Leaflet stylesheet',
})

const evaluateGuard = (publicDir = path.resolve(__dirname, '../public')) => {
  const files = []
  const violations = []
  const walk = (relativeDir) => {
    const directory = path.join(publicDir, relativeDir)
    // Do not follow symlinks, including public/ itself, into another checkout.
    if (!fs.lstatSync(directory).isDirectory()) {
      throw new Error(`public/${relativeDir} must be a real directory`)
    }
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        walk(relativePath)
      } else if (entry.isFile()) {
        files.push(relativePath)
        if (!Object.hasOwn(PUBLIC_FILES, relativePath)) {
          violations.push(`Undeclared file: public/${relativePath}`)
        }
      } else {
        violations.push(`Unsupported entry (symlink or special file): public/${relativePath}`)
      }
    }
  }
  walk('')
  const present = new Set(files)
  for (const file of Object.keys(PUBLIC_FILES)) {
    if (!present.has(file)) violations.push(`Registered file missing: public/${file}`)
  }
  return { ok: violations.length === 0, files: files.sort(), violations: violations.sort() }
}

const main = () => {
  try {
    const result = evaluateGuard()
    if (!result.ok) {
      console.error(`guard:public-files failed:\n${result.violations.join('\n')}`)
      console.error('The asset author must remove accidental files or declare intentional assets with their purpose in PUBLIC_FILES (scripts/guard-public-files.js). Remove obsolete registry entries when deleting assets.')
      process.exitCode = 1
      return
    }
    console.log(`guard:public-files passed (${result.files.length} registered files).`)
  } catch (error) {
    console.error(`guard:public-files failed: ${error.message}`)
    process.exitCode = 1
  }
}

if (require.main === module) main()

module.exports = { PUBLIC_FILES, evaluateGuard }
