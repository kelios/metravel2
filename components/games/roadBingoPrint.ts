import QRCode from 'qrcode'

import { escapeHtml } from '@/utils/htmlUtils'
import type { RoadBingoCard, RoadBingoSymbol } from './roadBingo'
import { BINGO_PICTOGRAM } from './roadBingoPictograms'

function printablePictogram(symbol: RoadBingoSymbol): string {
  return `<svg class="pictogram" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 24 24">
<path d="${BINGO_PICTOGRAM[symbol]}" fill="none" stroke="black" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
}

function addressQr(address: string): string {
  const { modules } = QRCode.create(address, { errorCorrectionLevel: 'M' })
  const margin = 4
  const size = modules.size + margin * 2
  const squares: string[] = []
  for (let row = 0; row < modules.size; row++) {
    for (let column = 0; column < modules.size; column++) {
      if (modules.get(row, column)) squares.push(`M${column + margin} ${row + margin}h1v1h-1z`)
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">
<rect width="${size}" height="${size}" fill="white"/><path d="${squares.join('')}" fill="black"/></svg>`
}

export function roadBingoPrintHtml(card: RoadBingoCard, instructions: string, address: string, printLabel: string): string {
  const cells = card.cells.map(cell =>
    '<div class="cell">' + (card.age === '3-5' ? printablePictogram(cell.symbol) : '') +
    escapeHtml(cell.text) + '</div>',
  ).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(card.title)}</title>
<style>@page{size:A4 portrait;margin:14mm}body{font:14pt system-ui,sans-serif;color:#111;background:#fff;margin:0}
main{break-inside:avoid}h1{font-size:24pt;margin:0 0 5mm}p{margin:0 0 5mm}
.grid{display:grid;grid-template-columns:repeat(4,1fr);border-top:1px dashed;border-left:1px dashed}
.cell{box-sizing:border-box;min-height:37mm;padding:2mm;display:flex;flex-direction:column;justify-content:center;text-align:center;border-right:1px dashed;border-bottom:1px dashed;overflow-wrap:anywhere}
.pictogram{width:9mm;height:9mm;align-self:center;margin-bottom:2mm}footer{margin-top:5mm;display:flex;align-items:center;gap:4mm;font-size:10pt}footer svg{width:24mm;height:24mm}.print-action{margin:0 0 4mm}@media print{.print-action{display:none}}</style></head>
<body><button class="print-action" data-print-action>${escapeHtml(printLabel)}</button><main><h1>${escapeHtml(card.title)}</h1><p>${escapeHtml(instructions)}</p>
<div class="grid">${cells}</div><footer>${addressQr(address + "?from=qr")}${escapeHtml(address)}</footer></main></body></html>`
}
