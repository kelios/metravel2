import type {PublishedBook} from './publication';
import {CoverTextError} from './coverText';

/** One outer and one inner face of the wrap: back + spine + front, then the inner sides behind them. */
export type SewnCoverLayout = {pageMm: [number, number]; spineMm: number; widthMm: number; heightMm: number};
type SewnBook = Pick<PublishedBook, 'artifacts' | 'profiles'>;

const PROFILE = 'album-a5';
const LEAF_MM = 0.125;
const BINDING_MM = 1;
// Outer face: side 4, spine, side 1. Turned over on its short edge it shows side 2, spine, side 3.
const FACES = [[3, 0], [1, 2]] as const;
const mmToPt = (value: number) => value * 72 / 25.4;

/**
 * Digital A5 v1 layout approved in #5384. The spine is an estimate from the actual sewn body: every
 * A4 side of that PDF is one finished leaf, tail blanks included. No sewn body means no sewn cover.
 */
export function sewnCoverLayout(book: SewnBook, profileId: string): SewnCoverLayout | null {
  if (profileId !== PROFILE) return null;
  const profile = book.profiles.find(item => item.id === profileId);
  const body = book.artifacts.find(file => file.profileId === profileId && file.purpose === 'home-sewn' && file.component === 'body');
  if (!profile || !body) return null;
  const spineMm = Math.ceil(BINDING_MM + body.pageCount * LEAF_MM);
  return {pageMm: [profile.widthMm, profile.heightMm], spineMm, widthMm: profile.widthMm * 2 + spineMm, heightMm: profile.heightMm};
}

/** Paper of the published edition (`render/styles.ts`): the spine and both faces must not show a seam. */
export const sewnCoverPaper = (style: PublishedBook['visualStyle']) => style === 'graphic' ? '#ffffff' : '#fffefa';

/** Places the four finished cover sides at 100 %, without bleed, resampling or a second text engine. */
export async function assembleSewnCoverPdf({coverBytes, layout, paperHex}: {coverBytes: Uint8Array; layout: SewnCoverLayout; paperHex: string}): Promise<Uint8Array> {
  const {PDFDocument, PrintScaling, Duplex, rgb} = await import('./pdfCoverVendor');
  const source = await PDFDocument.load(coverBytes, {updateMetadata: false});
  const [pageWidth, pageHeight] = layout.pageMm.map(mmToPt);
  const sides = source.getPages();
  if (sides.length !== 4 || sides.some(side => {
    const box = side.getMediaBox();
    return Math.abs(box.width - pageWidth) > 0.1 || Math.abs(box.height - pageHeight) > 0.1 || side.getRotation().angle % 360 !== 0;
  })) throw new CoverTextError('COVER_TEMPLATE_INVALID');
  const pdf = await PDFDocument.create({updateMetadata: false});
  const title = source.getTitle();
  if (title) pdf.setTitle(title);
  const embedded = await pdf.embedPdf(source, [0, 1, 2, 3]);
  const width = mmToPt(layout.widthMm), height = mmToPt(layout.heightMm);
  const paper = rgb(...[1, 3, 5].map(at => parseInt(paperHex.slice(at, at + 2), 16) / 255) as [number, number, number]);
  for (const [left, right] of FACES) {
    const face = pdf.addPage([width, height]);
    face.drawRectangle({x: 0, y: 0, width, height, color: paper});
    face.drawPage(embedded[left], {x: 0, y: 0});
    face.drawPage(embedded[right], {x: mmToPt(layout.pageMm[0] + layout.spineMm), y: 0});
  }
  // The wrap is wider than A4: ask the viewer not to shrink it and to turn the sheet on its short edge.
  const preferences = pdf.catalog.getOrCreateViewerPreferences();
  preferences.setPrintScaling(PrintScaling.None);
  preferences.setDuplex(Duplex.DuplexFlipShortEdge);
  return pdf.save({useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false});
}
