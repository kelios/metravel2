#!/usr/bin/env node

/**
 * Ensures critical public files (manifest.json, robots.txt, etc.)
 * are copied to the build output directory.
 * 
 * Expo should auto-copy /public files, but this script provides a safety net
 * for production deployments.
 * 
 * Usage:
 *   node scripts/copy-public-files.js [buildDir]
 * 
 * If buildDir is omitted, it defaults to dist/prod.
 */

const fs = require('fs');
const path = require('path');
const { copyServingFile } = require('./lib/servingArtifactModes');

const DEFAULT_BUILD_DIR = path.join(__dirname, '..', 'dist', 'prod');
const buildDirArg = process.argv[2] ? String(process.argv[2]).trim() : '';
const buildDir = buildDirArg ? path.resolve(buildDirArg) : DEFAULT_BUILD_DIR;
const publicDir = path.join(__dirname, '..', 'public');
const copyWebIcons = process.argv[3] === '--copy-web-icons';

const filesToCopy = [
  'manifest.json',
  'robots.txt',
  'llms.txt',
  // Expo's public/ copy skips dot-directories, so this is the only path that
  // puts assetlinks.json in the bundle. Without it Android App Links stay unverified.
  '.well-known/assetlinks.json',
  '.well-known/security.txt',
  'icon.svg',
  'travel-hero-preload-v2.js',
  'map-share-v2/receiver.html', // #4518: immutable isolated version-pinned receiver
  'static/quests/quest-default-cover.svg',
  'assets/icons/logo_yellow_512x512.png',
  'assets/icons/logo_yellow_192x192.png',
  'assets/icons/apple-touch-icon-180x180.png',
];

const webIcons = [
  'logo_yellow.png', 'logo_yellow_60x60.png', 'logo_yellow_192x192.png', 'logo_yellow_512x512.png', 'apple-touch-icon-180x180.png',
];
const externalFilesToCopy = [
  {
    source: path.join(__dirname, '..', 'node_modules', 'quill', 'dist', 'quill.snow.css'),
    destination: 'quill.snow.css',
  },
  ...(copyWebIcons ? webIcons.map(name => ({ source: path.join(__dirname, '..', 'assets', 'icons', name), destination: `assets/icons/${name}` })) : []),
];

if (!fs.existsSync(buildDir)) {
  console.error(`❌ Build directory not found: ${buildDir}`);
  process.exit(1);
}

if (!fs.existsSync(publicDir)) {
  console.error(`❌ Public directory not found: ${publicDir}`);
  process.exit(1);
}

let copiedCount = 0;
let skippedCount = 0;

for (const file of filesToCopy) {
  const srcPath = path.join(publicDir, file);
  
  if (!fs.existsSync(srcPath)) {
    console.log(`⚠️  Source file not found, skipping: ${file}`);
    skippedCount++;
    continue;
  }
  
  try {
    copyServingFile(buildDir, file, srcPath);
    console.log(`✅ Copied: ${file}`);
    copiedCount++;
  } catch (err) {
    console.error(`❌ Failed to copy ${file}:`, err.message);
    process.exitCode = 1;
  }
}

for (const file of externalFilesToCopy) {
  if (!fs.existsSync(file.source)) {
    console.log(`⚠️  Source file not found, skipping: ${file.destination}`);
    skippedCount++;
    continue;
  }

  try {
    copyServingFile(buildDir, file.destination, file.source);
    console.log(`✅ Copied: ${file.destination}`);
    copiedCount++;
  } catch (err) {
    console.error(`❌ Failed to copy ${file.destination}:`, err.message);
    process.exitCode = 1;
  }
}

console.log(`\n📦 Public files copy complete: ${copiedCount} copied, ${skippedCount} skipped`);
