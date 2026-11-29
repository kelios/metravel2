'use strict'

const zlib = require('node:zlib')
const { TABLE_MARKER } = require('./webChunkMetadataRuntime')

const DIGEST_PREFIX = 'mth1:'
const DIGEST_FIELD = `,"h":"${DIGEST_PREFIX}`
const MAX_RAW_BLOCK_BYTES = 65536
const options = {
  params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
  finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH,
}

function compressWebRuntime(source) {
  const table = source.indexOf(TABLE_MARKER)
  if (table < 0) return null
  const boundary = source.indexOf(DIGEST_FIELD, table)
  if (boundary < 0) return null
  const start = boundary + DIGEST_FIELD.length
  const end = source.indexOf('"', start)
  const tail = source.subarray(start)
  if (end <= start || tail.length > MAX_RAW_BLOCK_BYTES
      || !/^[A-Za-z0-9_-]+$/.test(source.toString('ascii', start, end))) {
    throw new Error('Invalid Brotli runtime digest block')
  }
  const prefix = zlib.brotliCompressSync(source.subarray(0, start), options)
  // RFC 7932 §9.2: ISLAST=0, four length nibbles, MLEN-1, ISUNCOMPRESSED=1.
  // FLUSH ends on a byte boundary. Append the literal bytes and an empty final block.
  const header = Buffer.alloc(3)
  header.writeUIntLE(((tail.length - 1) << 3) | (1 << 19), 0, 3)
  return Buffer.concat([prefix, header, tail, Buffer.from([0b11])])
}

module.exports = { DIGEST_PREFIX, compressWebRuntime }
