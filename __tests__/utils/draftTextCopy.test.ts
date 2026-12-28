import { parseDraftText, restoreDraftText, serializeDraftText } from '@/components/travel/upsert/draftTextCopy';
import type { TravelFormData } from '@/types/types';

const snapshot = {
  id: '787', ownerId: 'private', place_request_id: 'private', publish: true, token: 'private',
  gallery: [{ url: 'private' }], name: 'A trip', meta_description: 'Our walk',
  description: '<p>Part 1</p><p><img src="file:private">Part 2 <a href="https://private">A link</a></p>' +
    '<iframe src="private">private</iframe><script>private</script>',
  plus: 'Green file:///private content:private blob:private data:image/png;base64,private',
  minus: 'Rain /media?token=private Bearer private',
  recommendation: 'Water https://host/?access_token=private',
} as unknown as TravelFormData;

it('exports only visible text with no media, links, credentials, IDs or server status', () => {
  const file = serializeDraftText(snapshot);
  expect(file).not.toContain('private');
  expect(file).not.toContain('787');
  expect(parseDraftText(file)).toEqual({
    name: 'A trip', description: 'Part 1 Part 2 A link', plus: 'Green', minus: 'Rain',
    recommendation: 'Water', meta_description: 'Our walk',
  });
});

it('restores only present fields into the latest draft, escaping literal HTML on every import', () => {
  const fields = parseDraftText(JSON.stringify({ format: 'metravel-text-v1', fields: { description: '<b>text</b> & "more"' } }));
  const restored = restoreDraftText(snapshot, fields);
  expect(restored).toEqual({ ...snapshot, description: '<p>&lt;b&gt;text&lt;/b&gt; &amp; &quot;more&quot;</p>' });
  expect(restoreDraftText(snapshot, parseDraftText(serializeDraftText(restored))).description).toBe(restored.description);
});

it.each(['bad', '{}', '{"format":"new","fields":{"name":"trip"}}', ...[
  {}, { id: 1 }, { name: ['x'] }, { name: ' ' }, { name: 'X', publish: true }, { description: 'blob:file' },
  { description: 'x'.repeat(1024 * 1024) },
].map(fields => JSON.stringify({ format: 'metravel-text-v1', fields }))].map((source, i) => ({ source, i })))(
  'rejects malformed or oversized file $i', ({ source }) => expect(() => parseDraftText(source)).toThrow()
);

it('preserves ordinary words in the title and body of the text backup', () => {
  const fields = { name: 'The Basic Route', description: 'Our photograph: sunset on the river.' };
  expect(parseDraftText(serializeDraftText(fields as TravelFormData))).toEqual(fields);
});

it('still excludes credential headers, encoded Basic credentials and URI payloads after punctuation', () => {
  const data = { name: 'The Basic Route', description: 'Photo (ph:private) Authorization: Basic private Basic dXNlcjpwYXNz' };
  const file = serializeDraftText(data as TravelFormData);
  expect(file).not.toContain('private');
  expect(file).not.toContain('dXNlcjpwYXNz');
  expect(parseDraftText(file).name).toBe('The Basic Route');
});
