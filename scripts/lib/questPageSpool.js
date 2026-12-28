'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** Finished pages in memory: the default for a caller that keeps them anyway. */
function memorySpool() {
  let parts = [];
  return { put: (bytes) => parts.push(bytes) - 1, get: (index) => parts[index], clear: () => { parts = []; } };
}

/**
 * Finished pages on disk while their cohort waits for its verdict (#5294). The
 * worker's container bounds heap and off-heap memory together, so bytes that grow
 * with the catalog may live in neither. The file has no name: it goes with the
 * process, however that ends. `clear` reuses it for the next cohort.
 */
function fileSpool(directory = os.tmpdir()) {
  const folder = fs.mkdtempSync(path.join(directory, 'quest-pages-'));
  let fd;
  try {
    fd = fs.openSync(path.join(folder, 'pages'), 'wx+', 0o600);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
  let end = 0;
  return {
    put(bytes) {
      const start = end;
      for (let offset = 0; offset < bytes.length;) offset += fs.writeSync(fd, bytes, offset, bytes.length - offset, start + offset);
      end += bytes.length;
      return [start, bytes.length];
    },
    get([start, length]) {
      const bytes = Buffer.allocUnsafeSlow(length);
      for (let offset = 0; offset < length;) {
        const count = fs.readSync(fd, bytes, offset, length - offset, start + offset);
        if (!count) throw new Error('Quest page spool is cut short');
        offset += count;
      }
      return bytes;
    },
    clear() { end = 0; },
  };
}

/** Disk where there is any; without a writable temporary directory the output is the same, only memory grows. */
function pageSpool() {
  try {
    return fileSpool();
  } catch {
    return memorySpool();
  }
}

module.exports = { memorySpool, fileSpool, pageSpool };
