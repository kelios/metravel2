#!/usr/bin/env node
// Compact, auditable UI sidecar derived from *published catalog commit history*.
// Run after the catalog publication commit: node scripts/books/release-changes.mjs > data/travelBooks/release-changes.json
import { readFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import edition from '../../services/book/readyBooks/editionRevision.cjs'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..')
const catalogue='data/travelBooks/catalog.json'
const photoReissueCommit = '040c9680a9dde58a24cb383d9259296db3c0c251'
const osmCreditsCommit = '3a9b1422340695208f9d31e5f8e51e8d1e0c0aa6'
const knownNotes={
  [photoReissueCommit]:'photo-reissue',
  [osmCreditsCommit]:'osm-credits',
}
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:2*1024*1024})
const current=JSON.parse(readFileSync(resolve(root,catalogue),'utf8'))
const full=new Map()
for(const file of readdirSync(resolve(root,'data/travelBooks/releases')).filter(name=>/^[a-f0-9]{64}\.json$/.test(name)).sort()){
  for(const book of JSON.parse(readFileSync(resolve(root,'data/travelBooks/releases',file),'utf8')).books){
    const key=book.id+':'+book.revision
    const prior=full.get(key)
    if(prior&&JSON.stringify(prior)!==JSON.stringify(book))throw new Error('Conflicting immutable release: '+key)
    full.set(key,book)
  }
}
const history=new Map()
for(const commit of git('log','--reverse','--format=%H','--',catalogue).trim().split('\n').filter(Boolean)){
  const snapshot=JSON.parse(git('show',commit+':'+catalogue))
  for(const {id,revision} of snapshot.books){
    const entries=history.get(id)??[]
    // A page text layer (#5336) changes no printed file: it is not a new edition for the reader.
    if(!entries.length||!edition.sameEdition(entries.at(-1).revision,revision))entries.push({revision,commit})
    history.set(id,entries)
  }
}
const diff=(before,after)=>({
  added:[...after.keys()].filter(k=>!before.has(k)).length,
  removed:[...before.keys()].filter(k=>!after.has(k)).length,
  changed:[...after.keys()].filter(k=>before.has(k)&&before.get(k)!==after.get(k)).length,
})
const stops=b=>new Map(b.stops.map(s=>[s.id,JSON.stringify([s.title,s.page])]))
const files=(b,profile)=>new Map(b.artifacts.filter(a=>a.profileId===profile).map(a=>[a.id,a.sha256]))
const preview=(b,profile)=>new Map(b.preview.filter(p=>p.profileId===profile).flatMap(p=>p.pages.map(page=>[p.component+':'+page.number,page.sha256])))
const stickers=(b,profile)=>new Map(b.artifacts.filter(a=>a.profileId===profile&&a.purpose==='stickers').map(a=>[a.variant,a.sha256]))
const result=[]
for(const book of current.books){
  const chain=history.get(book.id)??[]
  const now=chain.at(-1), prior=chain.at(-2)
  if(!now||!edition.sameEdition(now.revision,book.revision))throw new Error('Current revision missing from committed publication history: '+book.id)
  if(!prior)continue // no proven previous revision; UI says no comparison available.
  const before=full.get(book.id+':'+prior.revision),after=full.get(book.id+':'+book.revision)
  if(!before||!after)throw new Error('Missing published revision snapshot: '+book.id)
  const profiles={}
  for(const profile of after.profiles){
    const id=profile.id
    if(!before.profiles.some(p=>p.id===id))continue
    const previousStickers=stickers(before,id),currentStickers=stickers(after,id)
    const stickerDiff=diff(previousStickers,currentStickers)
    profiles[id]={
      files:diff(files(before,id),files(after,id)),
      preview:diff(preview(before,id),preview(after,id)),
      stickers:!previousStickers.size&&!currentStickers.size?'none':!stickerDiff.added&&!stickerDiff.removed&&!stickerDiff.changed?'identical':'unverified',
    }
  }
  result.push({bookId:book.id,revision:book.revision,previousRevision:prior.revision,previousCommit:prior.commit,publicationCommit:now.commit,
    date:git('show','-s','--format=%ad','--date=short',now.commit).trim(),
    note:knownNotes[now.commit]??null,stops:diff(stops(before),stops(after)),bodyPagesBefore:before.bodyPageCount,bodyPagesAfter:after.bodyPageCount,profiles})
}
process.stdout.write(JSON.stringify({version:1,changes:result},null,2)+'\n')
