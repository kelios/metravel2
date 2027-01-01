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
    spool.close();
  });

  it('leaves no named file behind and aligns bytes for typed arrays', () => {
    const spool = fileSpool(directory);
    spool.put(Buffer.from('odd'));
    const numbers = new Float64Array([1.5, 2 ** 52, 3]);
    const bytes = spool.get(spool.put(Buffer.from(numbers.buffer)));
    expect(fs.readdirSync(directory)).toEqual([]);
    expect(Array.from(new Float64Array(bytes.buffer, bytes.byteOffset, 3))).toEqual(Array.from(numbers));
    spool.close();
  });

  it('falls back to memory where no temporary directory is writable', () => {
    const tmpdir = jest.spyOn(os, 'tmpdir').mockReturnValue(path.join(directory, 'missing'));
    try {
      const spool = pageSpool();
      expect(spool.get(spool.put(Buffer.from('page'))).toString()).toBe('page');
      spool.close();
    } finally {
      tmpdir.mockRestore();
    }
  });
  it('cleans the directory when opening the pages file fails', () => {
    const open = jest.spyOn(fs, 'openSync').mockImplementationOnce(() => { throw new Error('open failed'); });
    try {
      expect(() => fileSpool(directory)).toThrow('open failed');
      expect(fs.readdirSync(directory)).toEqual([]);
    } finally {
      open.mockRestore();
    }
  });

  it('closes the descriptor if unlinking fails', () => {
    const remove = jest.spyOn(fs, 'rmSync').mockImplementationOnce(() => { throw new Error('unlink failed'); });
    const close = jest.spyOn(fs, 'closeSync');
    try {
      expect(() => fileSpool(directory)).toThrow('unlink failed');
      expect(close).toHaveBeenCalledTimes(1);
      expect(() => fs.fstatSync(close.mock.calls[0][0])).toThrow();
    } finally {
      const folder = remove.mock.calls[0][0];
      remove.mockRestore();
      close.mockRestore();
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it('truncates the finished cohort and closes its anonymous descriptor idempotently', () => {
    const truncate = jest.spyOn(fs, 'ftruncateSync');
    const close = jest.spyOn(fs, 'closeSync');
    const spool = fileSpool(directory);
    try {
      const previous = spool.put(Buffer.from('old page'));
      spool.clear();
      const fd = truncate.mock.calls[0][0];
      expect(truncate).toHaveBeenCalledWith(fd, 0);
      expect(fs.fstatSync(fd).size).toBe(0);
      expect(() => spool.get(previous)).toThrow('Quest page spool is cut short');
      const next = spool.put(Buffer.from('next'));
      expect(next).toEqual([0, 4]);
      expect(spool.get(next).toString()).toBe('next');
      spool.close();
      spool.close();
      expect(close.mock.calls.filter(([closed]) => closed === fd)).toHaveLength(1);
      expect(() => fs.fstatSync(fd)).toThrow();
      expect(fs.readdirSync(directory)).toEqual([]);
    } finally {
      spool.close();
      truncate.mockRestore();
      close.mockRestore();
    }
  });
});
