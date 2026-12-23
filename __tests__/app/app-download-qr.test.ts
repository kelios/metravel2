/** @jest-environment node */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import { APP_STORE_LISTING_URLS } from '@/constants/appStore';

// Verify every black module and the four-module quiet zone against the
// official store URL. No external QR service or browser encoder is involved.
it.each(['ios', 'android'] as const)('#4638 %s static QR exactly encodes official store listing', platform => {
  const url = APP_STORE_LISTING_URLS[platform];
  expect(url).toBe(platform === 'ios' ? 'https://apps.apple.com/app/id6801264369' : 'https://play.google.com/store/apps/details?id=by.metravel.app');
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const size = modules.size + 8;
  const svg = readFileSync(path.join(process.cwd(), `public/assets/images/app-store-${platform}-qr.svg`), 'utf8');
  expect(svg).toContain(`viewBox="0 0 ${size} ${size}"`);
  const d = /<path fill="#000" d="([^"]+)"/.exec(svg)?.[1];
  expect(d).toBeTruthy();
  const black = new Set<string>();
  for (const match of d!.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    const [, x, y, width] = match.map(Number);
    for (let column = x; column < x + width; column++) black.add(`${column},${y}`);
  }
  let expected = 0;
  for (let row = 0; row < modules.size; row++) for (let col = 0; col < modules.size; col++) {
    if (modules.get(row, col)) expected++;
    expect(black.has(`${col + 4},${row + 4}`)).toBe(Boolean(modules.get(row, col)));
  }
  expect(black.size).toBe(expected);
});
