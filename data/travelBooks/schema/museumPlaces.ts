import {z} from 'zod';
import {identifier, nonempty} from './primitives';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const https = z.string().regex(/^https:\/\/\S+$/);
const osmObject = z.string().regex(/^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/);

/**
 * Checked places of one exact museum-passport edition (#5337). `null` is an explicit
 * «not confirmed»: such a museum stays in the list and never gets a guessed point.
 */
export const museumPlacesSchema = z.strictObject({
  schemaVersion: z.literal(1), bookId: identifier, revision: identifier,
  attribution: nonempty, attributionUrl: https,
  districts: z.array(z.strictObject({number: z.number().int().min(1).max(18), name: nonempty, sourceUrl: osmObject})).min(1),
  museums: z.array(z.strictObject({
    number: z.number().int().positive(), title: nonempty,
    entrance: z.strictObject({
      lat: z.number().min(49.9).max(50.2), lng: z.number().min(19.7).max(20.3),
      precision: nonempty, sourceUrl: osmObject, officialUrl: https, verifiedAt: date,
    }).nullable(),
    district: z.strictObject({number: z.number().int(), sourceUrl: osmObject, verifiedAt: date}).nullable(),
  })).min(1),
}).superRefine((places, ctx) => {
  const fail = (message: string) => ctx.addIssue({code: 'custom', message});
  const known = new Set(places.districts.map(district => district.number));
  if (known.size !== places.districts.length) fail('Districts cannot repeat');
  if (places.museums.some((museum, index) => museum.number !== index + 1)) fail('Museum places must keep the edition numbering');
  if (places.museums.some(museum => museum.district && !known.has(museum.district.number))) fail('Museum districts must be listed');
});

/** Compact page copy, written by `scripts/books/compact-museum-places.cjs`; district 0 is «not confirmed». */
export type MuseumPlaces = {
  bookId: string; revision: string; attribution: string; attributionUrl: string;
  districts: Record<string, string>;
  places: readonly (readonly number[])[];
};
