import React from 'react';
import { createHash, webcrypto } from 'node:crypto';
import { ReadableStream } from 'node:stream/web';
import { fireEvent, render, screen } from '@testing-library/react';
import JSZip from 'jszip';
import BookPackAction from '@/components/books/edition/BookPackAction.web';
import { bookPackPlan } from '@/services/book/readyBooks/bookPackPlan';
import { publishedFixture } from '../../services/book/readyBooks/publicationFixtures';

jest.mock('@/components/books/bookCopy', () => ({ useBookCopy: () => (key: string) => key }));

it('prepares the selected book through the web action and downloads a readable archive only on request', async () => {
  const book = publishedFixture();
  const sample = book.artifacts.find(file => file.profileId === 'album-a5')!;
  const instruction = { ...sample, id: 'guide', purpose: 'instructions' as const, component: 'instructions' as const };
  const assets = new Map<string, Uint8Array>();
  const artifacts = [...book.artifacts, instruction].map((file, i) => {
    const uri = `https://example.invalid/fixture/${i}.pdf`;
    const bytes = new TextEncoder().encode('%PDF-' + file.id);
    assets.set(uri, bytes);
    return { ...file, uri, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  });
  const plan = bookPackPlan({ ...book, artifacts }, 'album-a5', 'print-shop')!;
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async input => ({
    ok: true, headers: new Headers(),
    body: new ReadableStream({ start(controller) { controller.enqueue(assets.get(String(input))); controller.close(); } }),
  } as Response));
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const objectUrl = jest.fn((_blob: Blob) => 'blob:fixture');
  const original = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const subtle = Object.getOwnPropertyDescriptor(crypto, 'subtle');
  try {
    Object.defineProperty(crypto, 'subtle', { configurable: true, value: webcrypto.subtle });
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: objectUrl });
    render(<BookPackAction plan={plan} />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'bookPackPrepare' }));
    const download = await screen.findByRole('button', { name: 'bookPackDownload' });
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual(plan.entries.map(entry => entry.file.uri));
    expect(click).not.toHaveBeenCalled();
    fireEvent.click(download);
    expect(click).toHaveBeenCalledTimes(1);
    expect(click.mock.contexts[0].download).toBe(plan.filename);
    const archive = await JSZip.loadAsync(objectUrl.mock.calls[0][0], { checkCRC32: true });
    expect(Object.keys(archive.files)).toEqual(plan.entries.map(entry => entry.name));
    for (const entry of plan.entries) {
      expect(await archive.file(entry.name)!.async('uint8array')).toEqual(assets.get(entry.file.uri));
    }
  } finally {
    jest.restoreAllMocks();
    if (original) Object.defineProperty(URL, 'createObjectURL', original);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (subtle) Object.defineProperty(crypto, 'subtle', subtle);
    else Reflect.deleteProperty(crypto, 'subtle');
  }
});
