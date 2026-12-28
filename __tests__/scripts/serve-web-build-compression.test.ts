/** @jest-environment node */
const fs = require('fs')
const path = require('path')
const http = require('http')
const zlib = require('zlib')
const { makeTempDir, removeDir } = require('./cli-test-utils')

const buildDir = makeTempDir('serve-web-build-compression-')
const staticPath = '/_expo/static/js/web/demo-0123456789abcdef.js'
const cssPath = '/_expo/static/css/style-0123456789abcdef.css'
const js = Buffer.from('const example = "same source bytes for all clients";\n'.repeat(200))
const css = Buffer.from('.demo { color: red; display: block; }\n'.repeat(100))
const html = Buffer.from('<html><body>' + 'same public content '.repeat(100) + '</body></html>')
const font = Buffer.from('a synthetic font body '.repeat(100))
const image = Buffer.from('opaque already-compressed image test')
const files: Array<[string, Buffer]> = [[staticPath, js], [cssPath, css], ['/index.html', html], ['/font.ttf', font], ['/font.otf', font], ['/image.png', image]]
for (const [file, bytes] of files) {
  const destination = path.join(buildDir, file)
  fs.mkdirSync(path.dirname(destination), { recursive: true })
  fs.writeFileSync(destination, bytes)
}
process.env.E2E_BUILD_DIR = buildDir
const { server, prepareStaticDelivery } = require('../../scripts/serve-web-build')
let port: number
beforeAll(async () => {
  await prepareStaticDelivery()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = server.address().port
})
afterAll(async () => {
  if (server.listening) await new Promise<void>((resolve) => server.close(resolve))
  removeDir(buildDir)
})

function request(url: string, encoding?: string, method = 'GET'): Promise<{ status: number, headers: any, body: Buffer }> {
  return new Promise((resolve, reject) => {
    const headers = encoding == null ? {} : { 'Accept-Encoding': encoding }
    const req = http.request({ hostname: '127.0.0.1', port, path: url, method, headers }, (response: any) => {
      const chunks: Buffer[] = []
      response.on('data', (data: Buffer) => chunks.push(data))
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }))
      response.on('error', reject)
    })
    req.on('error', reject)
    req.end()
  })
}

function check(reply: Awaited<ReturnType<typeof request>>, encoding: string | null, source: Buffer, mime: string) {
  expect(reply.status).toBe(200)
  expect(reply.headers['content-type']).toContain(mime)
  expect(reply.headers.vary).toContain('Accept-Encoding')
  expect(reply.headers['content-encoding']).toBe(encoding ?? undefined)
  expect(Number(reply.headers['content-length'])).toBe(reply.body.length)
  expect(reply.body.length).toBeGreaterThan(0)
  const decoded = encoding === 'br' ? zlib.brotliDecompressSync(reply.body)
    : encoding === 'gzip' ? zlib.gunzipSync(reply.body) : reply.body
  expect(decoded).toEqual(source)
}

test('actual browser-supported static encoding uses exact production sidecar bytes, HEAD agrees', async () => {
  const reply = await request(staticPath, 'gzip, deflate, br, zstd')
  check(reply, 'br', js, 'application/javascript')
  expect(reply.body).toEqual(fs.readFileSync(path.join(buildDir, staticPath) + '.br'))
  const head = await request(staticPath, 'br', 'HEAD')
  expect(head.headers['content-length']).toBe(reply.headers['content-length'])
  expect(head.headers['content-encoding']).toBe('br')
  expect(head.body).toHaveLength(0)
  check(await request(cssPath, 'br'), 'br', css, 'text/css')
})

test.each([
  ['gzip', 'gzip'], ['br;q=0, gzip', 'gzip'], ['br;q=0, gzip;q=0', null],
  ['identity', null], [undefined, null], ['br;q=0.1,gzip;q=1', 'gzip'],
  ['br ; q=0, *;q=1', 'gzip'], ['br ;q=1, identity;q=0', 'br'],
  ['br;q=0, *;q=1', 'gzip'], ['br;q=0.5, identity;q=1', null],
])('negotiates %s without returning unacceptable content', async (header, expected) => {
  check(await request(staticPath, header ?? undefined), expected, js, 'application/javascript')
})

test('all supported choices expressly forbidden produces 406; direct sidecars are not resources', async () => {
  expect((await request(staticPath, 'br;q=0,gzip;q=0,identity;q=0')).status).toBe(406)
  expect((await request(staticPath + '.br', 'br')).status).toBe(404)
})

test('dynamic HTML fallback and font obey encoding, image identity preserved', async () => {
  check(await request('/missing-page', 'br'), 'br', html, 'text/html')
  check(await request('/font.ttf', 'br'), 'br', font, 'font/ttf')
  check(await request('/font.ttf', 'gzip'), 'gzip', font, 'font/ttf')
  check(await request('/font.otf', 'br,gzip'), null, font, 'font/otf')
  check(await request('/font.otf', 'gzip'), null, font, 'font/otf')
  check(await request('/image.png', 'br,gzip'), null, image, 'image/png')
})

test('sidecar modified after preparation fails rather than serving different bytes', async () => {
  const dest = path.join(buildDir, staticPath) + '.br'
  const original = fs.readFileSync(dest)
  try {
    fs.writeFileSync(dest, zlib.brotliCompressSync(Buffer.from('different source')))
    expect((await request(staticPath, 'br')).status).toBe(500)
    check(await request(staticPath, 'gzip'), 'gzip', js, 'application/javascript')
  } finally { fs.writeFileSync(dest, original) }
})

export {}
