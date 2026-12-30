#!/usr/bin/env node
// Check every published ready-book file in storage and carry only the publication
// pointer into the atomic web release. The files themselves live in S3 (#2971,
// scripts/books/storage.cjs); the release and the VPS disk never hold them.
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');

const {MAX_TEXT_BYTES,matchesIdentity,textLayerDescriptorSchema,validateTextLayerDocument}=require('../../services/book/readyBooks/pageTextContract.cjs');

const BASE = 'https://metravel.by/travel-books/';
const ROOT_BASE = '/travel-books/';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

/** The detail's deferred contents never carry photos, preview arrays or file metadata. */
function bookContentsIndex(manifest) {
  if (!Array.isArray(manifest.bookMetadata) || manifest.bookMetadata.length !== manifest.books.length) throw new Error('Book contents require pinned edition metadata');
  return {schemaVersion: 1, books: manifest.books.map(book => {
    const metadata = manifest.bookMetadata.filter(asset => asset.bookId === book.id && asset.revision === book.revision);
    if (metadata.length !== 1 || metadata[0].sha256 !== hash(Buffer.from(JSON.stringify(book) + '\n'))) throw new Error('Book contents metadata differs from the published record');
    return {id: book.id, revision: book.revision, metadataSha256: metadata[0].sha256,
      stops: book.stops.map(({id, title, page}) => ({id, title, page}))};
  })};
}

// Only preview images (including their cover alias) may omit our origin.
function publicationAssetLocation(uri, previewBook) {
  if (typeof uri !== 'string' || /[%\\?#\s]/.test(uri)) throw new Error('Invalid publication asset URI');
  let relative;
  if (uri.startsWith(BASE)) relative = uri.slice(BASE.length);
  else if (previewBook && uri.startsWith(ROOT_BASE)) relative = uri.slice(ROOT_BASE.length);
  else throw new Error('Invalid publication asset URI');
  if (!relative || relative.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Invalid publication asset path');
  if (previewBook && (!relative.startsWith(previewBook.id + '/' + previewBook.revision + '/') || !relative.endsWith('.webp'))) throw new Error('Preview resource revision or path differs');
  return {uri: BASE + relative, relative};
}

function collectAssets(manifests) {
  const assets = new Map();
  for (const manifest of manifests) {
    if (manifest.schemaVersion !== 1 || manifest.releaseId !== 'travel-books-v1' || !Array.isArray(manifest.books)) throw new Error('Invalid publication manifest');
    if (manifest.miniDiaries !== undefined && !Array.isArray(manifest.miniDiaries)) throw new Error('Invalid mini diary catalogue');
    if (manifest.museumPassports !== undefined && !Array.isArray(manifest.museumPassports)) throw new Error('Invalid museum passport catalogue');
    const identities = [...manifest.books, ...(manifest.miniDiaries ?? []), ...(manifest.museumPassports ?? [])];
    if ((manifest.miniDiaries || manifest.museumPassports) && ['id','slug'].some(field => new Set(identities.map(edition => edition[field])).size !== identities.length)) throw new Error('Publication catalogue identity overlaps');
    for (const diary of manifest.miniDiaries ?? []) {
      if (typeof diary.id !== 'string' || typeof diary.revision !== 'string' || typeof diary.slug !== 'string' ||
          !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(diary.id) || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(diary.revision) ||
          !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(diary.slug)) throw new Error('Invalid mini diary identity');
      for (const [file, name, mime] of [[diary.pdf,'read.pdf','application/pdf'],[diary.cover,'cover.webp','image/webp'],[diary.preview,'preview.webp','image/webp']]) {
        const relative = `${diary.id}/${diary.revision}/${name}`;
        if (!file || file.uri !== BASE + relative || file.mime !== mime || !Number.isSafeInteger(file.bytes) || file.bytes < 1 || file.bytes > 2*1024*1024 || !/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error('Invalid mini diary resource: ' + relative);
        const prior = assets.get(relative);
        if (prior && (prior.bytes !== file.bytes || prior.sha256 !== file.sha256)) throw new Error('Immutable mini diary asset changed: ' + relative);
        assets.set(relative,{uri:file.uri,relative,bytes:file.bytes,sha256:file.sha256,kind:'mini-diary',bookId:diary.id,revision:diary.revision});
      }
    }
    for (const passport of manifest.museumPassports ?? []) {
      if (typeof passport.id !== 'string' || typeof passport.revision !== 'string' || typeof passport.slug !== 'string' ||
          !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(passport.id) || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(passport.revision) ||
          !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(passport.slug)) throw new Error('Invalid museum passport identity');
      for (const [key, name, mime] of [['read','read.pdf','application/pdf'],['booklet','booklet-a3.pdf','application/pdf'],['wrapCover','cover-a3.pdf','application/pdf'],['stickers','stickers-a4.pdf','application/pdf'],...(passport.envelope===undefined?[]:[['envelope','envelope-a4.pdf','application/pdf']]),['cover','cover.webp','image/webp'],['preview','preview.webp','image/webp']]) {
        const file = passport[key], relative = `${passport.id}/${passport.revision}/${name}`;
        const cap = mime === 'image/webp' ? 2*1024*1024 : 100*1024*1024;
        if (!file || file.uri !== BASE + relative || file.mime !== mime || !Number.isSafeInteger(file.bytes) || file.bytes < 1 || file.bytes > cap || !/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error('Invalid museum passport resource: ' + relative);
        const prior = assets.get(relative);
        if (prior && (prior.bytes !== file.bytes || prior.sha256 !== file.sha256)) throw new Error('Immutable museum passport asset changed: ' + relative);
        assets.set(relative, {uri:file.uri,relative,bytes:file.bytes,sha256:file.sha256,kind:'museum-passport',bookId:passport.id,revision:passport.revision});
      }
    }
    const metadata=manifest.bookMetadata;
    if(metadata!==undefined&&(!Array.isArray(metadata)||metadata.length!==manifest.books.length||new Set(metadata.map(asset=>asset.bookId)).size!==manifest.books.length||metadata.some(asset=>!manifest.books.some(book=>book.id===asset.bookId&&book.revision===asset.revision))))throw new Error('Book metadata must cover every exact current edition');
    for (const book of manifest.books) {
      const bookMetadata=metadata?.find(asset=>asset.bookId===book.id);
      if(bookMetadata&&(bookMetadata.kind!=='book-metadata'||bookMetadata.mime!=='application/json'||bookMetadata.uri!==`${BASE}${book.id}/${book.revision}/book.json`))throw new Error('Invalid book metadata identity');
      if(bookMetadata){const canonical=Buffer.from(JSON.stringify(book)+'\n');if(bookMetadata.bytes!==canonical.length||bookMetadata.sha256!==hash(canonical))throw new Error('Book metadata must match the exact raw published record');}
      const cover=book.coverPersonalization;
      // v1: the two shared inscriptions of revisions up to 02.11.2026; v2: per-edition inscriptions (#2946).
      if(cover&&(![1,2].includes(cover.schemaVersion)||!Array.isArray(cover.templates)||cover.templates.length!==6||new Set(cover.templates.map(t=>t.profileId+':'+t.mode)).size!==6))throw new Error('Invalid cover personalization resources');
      const guidePages=book.printGuidePages??[];
      const directory=book.printDirectory;
      if(Boolean(book.printGuidePages)!==Boolean(directory)||book.printGuidePages&&(guidePages.length!==2||new Set(guidePages.map(p=>p.profileId)).size!==2||guidePages.some(p=>!['pocket-150x100','album-a5'].includes(p.profileId))))throw new Error('Invalid print document resources');
      const previewPages=book.preview.flatMap(group=>group.pages);
      const textLayers=book.preview.flatMap(group=>{
        if(group.textLayer===undefined)return [];
        const descriptor=textLayerDescriptorSchema.parse(group.textLayer);
        const reading=book.artifacts.filter(a=>a.purpose==='read'&&a.profileId===group.profileId&&a.component===group.component);
        if(reading.length!==1||reading[0].revision!==book.revision||group.revision!==book.revision||group.sourceSha256!==reading[0].sha256||group.pages.length!==reading[0].pageCount||group.pages.some((page,i)=>page.number!==i+1)||!matchesIdentity(descriptor,{bookId:book.id,revision:book.revision,profileId:group.profileId,component:group.component,sourceSha256:reading[0].sha256,pageCount:reading[0].pageCount}))throw new Error('Text layer differs from exact reading PDF and preview identity');
        return [group.textLayer];
      });
      if(new Set(textLayers.map(d=>d.uri)).size!==textLayers.length)throw new Error('Duplicate text layer');
      if(book.coverUri!==undefined)publicationAssetLocation(book.coverUri,book);
      const entries = [...(bookMetadata?[bookMetadata]:[]),...guidePages,...(directory?[directory]:[]),...book.artifacts, ...previewPages,...textLayers, ...(cover?[cover.font,cover.font.license,...cover.templates]:[])];
      for (const entry of entries) {
        const {bytes, sha256} = entry;
        const {uri,relative}=publicationAssetLocation(entry.uri,previewPages.includes(entry)?book:undefined);
        if (!/\.(pdf|webp|ttf|txt|html|json)$/.test(relative)) throw new Error('Invalid publication asset path');
        const extension=relative.split('.').pop();
        const guideEntry=guidePages.includes(entry),directoryEntry=entry===directory,metadataEntry=entry===bookMetadata,textEntry=textLayers.includes(entry);
        if(extension==='html'&&!guideEntry||extension==='json'&&!directoryEntry&&!metadataEntry&&!textEntry)throw new Error('Print document must be declared');
        if((guideEntry||directoryEntry)&&(!uri.startsWith(BASE+book.id+'/'+book.revision+'/')||entry.mime!==(guideEntry?'text/html':'application/json')||extension!==(guideEntry?'html':'json')||(guideEntry?!uri.endsWith('/'+entry.profileId+'/instructions.html'):!uri.endsWith('/providers.json'))))throw new Error('Print document revision, path or MIME differs');
        const coverEntry=cover&&(entry===cover.font||entry===cover.font.license||cover.templates.includes(entry));
        if((extension==='ttf'||extension==='txt')&&!coverEntry)throw new Error('Font and license must be declared cover resources');
        if(coverEntry&&(!uri.includes('/'+book.id+'/'+book.revision+'/')||entry.mime!==({pdf:'application/pdf',ttf:'font/ttf',txt:'text/plain'})[extension]))throw new Error('Cover resource revision or MIME differs');
        const cap=textEntry?MAX_TEXT_BYTES:guideEntry||directoryEntry||metadataEntry?1024*1024:extension==='ttf'?2*1024*1024:extension==='txt'?64*1024:coverEntry?20*1024*1024:100*1024*1024;
        if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > cap || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error('Invalid publication asset integrity');
        const prior = assets.get(relative);
        if (prior && (prior.bytes !== bytes || prior.sha256 !== sha256)) throw new Error('Immutable publication asset changed');
        assets.set(relative, {uri, relative, bytes, sha256,...(textEntry?{kind:'book-page-text',descriptor:entry}:metadataEntry?{kind:'book-metadata',bookId:book.id,revision:book.revision}:guideEntry?{kind:'print-guide',bookId:book.id,revision:book.revision}:directoryEntry?{kind:'print-directory'}:{})});
      }
    }
  }
  return [...assets.values()];
}

function checkContent(asset, bytes) {
  const extension=asset.relative.split('.').pop();
  if(extension==='pdf'&&bytes.subarray(0,5).toString()!=='%PDF-')throw new Error('Invalid PDF publication resource');
  if(extension==='webp'&&(bytes.subarray(0,4).toString()!=='RIFF'||bytes.subarray(8,12).toString()!=='WEBP'))throw new Error('Invalid WebP publication resource');
  if(extension==='ttf'&&!bytes.subarray(0,4).equals(Buffer.from([0,1,0,0])))throw new Error('Invalid full TTF publication resource');
  if(extension==='html'){
    const html=bytes.toString('utf8');
    if(!html.startsWith('<!doctype html>')||!html.includes('<html lang="ru">')||!html.includes('<meta charset="utf-8">')||!html.includes(asset.revision)||/<(?:script|iframe|object|embed|form|base|link)\b|\son[a-z]+\s*=/i.test(html))throw new Error('Invalid static print guide');
    for(const match of html.matchAll(/href="([^"]+)"/g)){const url=new URL(match[1].replace(/&amp;/g,'&'));if(url.origin!=='https://metravel.by'||url.search||url.hash||(!url.pathname.startsWith(`/travel-books/${asset.bookId}/${asset.revision}/`)&&!/^\/books\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(url.pathname)))throw new Error('External or mixed-revision HTML link');}
  }
  if(extension==='json'){
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if(asset.kind==='book-page-text'){
      if(bytes.length>MAX_TEXT_BYTES||asset.descriptor.bytes!==bytes.length||asset.descriptor.sha256!==hash(bytes))throw new Error('Incorrect text layer bytes');
      validateTextLayerDocument(asset.descriptor,data);
      return;
    }
    if(asset.kind==='book-metadata'){
      if(data.id!==asset.bookId||data.revision!==asset.revision||!['places','quests'].includes(data.kind??'places')||!Array.isArray(data.artifacts)||!data.artifacts.length||!Array.isArray(data.preview)||data.preview.length!==4)throw new Error('Invalid book metadata JSON');
    }else if(asset.kind!=='print-directory'||![1,2].includes(data.schemaVersion)||!Array.isArray(data.providers)||!data.providers.length||!Array.isArray(data.cities)||!data.cities.length)throw new Error('Invalid provider directory JSON');
  }
  if(extension==='txt'&&!bytes.toString('utf8').includes('SIL OPEN FONT LICENSE Version 1.1'))throw new Error('Invalid font license publication resource');
}

async function readJson(file) { return JSON.parse(await fs.readFile(file, 'utf8')); }

async function ensureDirectory(root, relative) {
  if (path.isAbsolute(relative) || relative.split(path.sep).includes('..')) throw new Error('Publication directory escapes root');
  let directory = root;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    directory = path.join(directory, part);
    try { await fs.mkdir(directory); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (!(await fs.lstat(directory)).isDirectory()) throw new Error('Publication directory escapes root through a symlink');
  }
  return directory;
}

/** Fresh staging metadata must never follow or overwrite an existing leaf. */
async function writePublicationStagingMetadata(root, {manifest, related, acceptance}) {
  const entries = [['manifest.json', manifest], ['related.json', related], ['supplement-acceptance.json', acceptance]];
  for (const [name] of entries) {
    try { await fs.lstat(path.join(root, name)); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    throw new Error('Publication staging metadata already exists: ' + name);
  }
  for (const [name, bytes] of entries) await fs.writeFile(path.join(root, name), bytes, {flag: 'wx'});
}

/** The current manifest first, then every immutable snapshot, each checked against its file name. */
async function publicationManifests(root) {
  const manifestPath = path.join(root, 'data/travelBooks/manifest.json');
  // Historical releases before C1 do not contain a publication manifest.
  let current;
  try { current = await readJson(manifestPath); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  if (current.bookMetadata) {
    const contents = await readJson(path.join(root, 'data/travelBooks/contents.json'));
    if (JSON.stringify(contents) !== JSON.stringify(bookContentsIndex(current))) throw new Error('Book contents index differs from the current publication');
  }
  if (current.bookMetadata || current.miniDiaries?.length || current.museumPassports?.length) {
    const catalogue = await readJson(path.join(root, 'data/travelBooks/catalog.json'));
    if (JSON.stringify(catalogue.museumPassports ?? []) !== JSON.stringify(current.museumPassports ?? [])) throw new Error('Museum passport catalogue differs from the current publication');
    if (JSON.stringify(catalogue.miniDiaries ?? []) !== JSON.stringify(current.miniDiaries ?? [])) {
      throw new Error('Mini diary catalogue differs from the current publication');
    }
  }
  const manifests = [current];
  const releases = path.join(root, 'data/travelBooks/releases');
  let snapshots = [];
  try { snapshots = (await fs.readdir(releases)).filter(file => /^[a-f0-9]{64}\.json$/.test(file)).sort(); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const file of snapshots) {
    const bytes = await fs.readFile(path.join(releases, file));
    if (hash(bytes) + '.json' !== file) throw new Error('Publication snapshot checksum mismatch');
    manifests.push(JSON.parse(bytes));
  }
  return manifests;
}

/**
 * Every file of the current editions must be confirmed in storage before the
 * release is built; the release itself receives only `travel-books/manifest.json`.
 * Snapshots stay checked metadata for rollback but hold no files (#2971).
 */
async function copyPublication({root, buildDir, verify}) {
  const manifests = await publicationManifests(root);
  if (!manifests.length) return {files: 0, bytes: 0};
  const assets = collectAssets(manifests.slice(0, 1));
  await verify(assets);
  const outputRoot = await fs.realpath(buildDir);
  const books = await ensureDirectory(outputRoot, 'travel-books');
  const pointer = path.join(books, 'manifest.json');
  await fs.rm(pointer, {force: true});
  await fs.writeFile(pointer, JSON.stringify(manifests[0], null, 2) + '\n', {flag: 'wx'});
  // Build gate: nothing else may reach the release under /travel-books/ (e.g. via public/).
  const entries = await fs.readdir(books);
  if (entries.length !== 1) throw new Error('The release must carry only travel-books/manifest.json; book files belong in storage: ' + entries.filter(name => name !== 'manifest.json').join(', '));
  return {files: assets.length, bytes: assets.reduce((total, asset) => total + asset.bytes, 0)};
}

/** `.codex-temp` of the canonical checkout, shared by its worktrees (deploys build in one). */
function canonicalTemp(root) {
  const common = execFileSync('git', ['rev-parse', '--git-common-dir'], {cwd: root, encoding: 'utf8'}).trim();
  return path.join(path.resolve(root, common, '..'), '.codex-temp');
}

if (require.main === module) {
  const root = path.resolve(__dirname, '../..');
  const {verifyAssets} = require('./storage.cjs');
  const cacheFile = path.join(canonicalTemp(root), 'books-storage-verified.json');
  copyPublication({root, buildDir: path.resolve(process.argv[2] || 'dist/prod'), verify: assets => verifyAssets(assets, {cacheFile})})
    .then(result => console.log(`Ready books: ${result.files} files of the current editions confirmed in storage (${result.bytes} bytes), release carries only the manifest`))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = {collectAssets, copyPublication, publicationManifests, canonicalTemp, ensureDirectory, checkContent, writePublicationStagingMetadata, publicationAssetLocation, bookContentsIndex};
