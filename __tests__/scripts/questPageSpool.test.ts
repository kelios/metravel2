import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { makeTempDir, removeDir } from './cli-test-utils';

const { fileSpool, memorySpool, pageSpool } = require('../../scripts/lib/questPageSpool');

describe('quest page spool (#5430)', () => {
  const directory = makeTempDir('quest-spool-test-');
  afterAll(() => removeDir(directory));

  it.each([['file', () => fileSpool(directory)], ['memory', memorySpool]])('%s spool returns every page and is reused after clear', (_name, create) => {
    const spool = create();
    const pages = ['Первая страница', '', 'x'.repeat(300_000)].map((text) => Buffer.from(text));
    const refs = pages.map((page) => spool.put(page));
    // Pages are read in any order and more than once.
    for (const index of [2, 0, 1, 0]) expect(spool.get(refs[index]).equals(pages[index])).toBe(true);
    spool.clear();
    const next = spool.put(Buffer.from('Вторая когорта'));
    expect(spool.get(next).toString()).toBe('Вторая когорта');
  });

  it('leaves no named file behind and aligns bytes for typed arrays', () => {
    const spool = fileSpool(directory);
    spool.put(Buffer.from('odd'));
    const numbers = new Float64Array([1.5, 2 ** 52, 3]);
    const bytes = spool.get(spool.put(Buffer.from(numbers.buffer)));
    expect(fs.readdirSync(directory)).toEqual([]);
    expect(Array.from(new Float64Array(bytes.buffer, bytes.byteOffset, 3))).toEqual(Array.from(numbers));
  });

  it('falls back to memory where no temporary directory is writable', () => {
    const tmpdir = jest.spyOn(os, 'tmpdir').mockReturnValue(path.join(directory, 'missing'));
    try {
      const spool = pageSpool();
      expect(spool.get(spool.put(Buffer.from('page'))).toString()).toBe('page');
    } finally {
      tmpdir.mockRestore();
    }
  });
});
