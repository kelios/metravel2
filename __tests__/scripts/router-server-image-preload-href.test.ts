/** @jest-environment node */

import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { DomUtils, parseDocument } from 'htmlparser2'

const { renderToStaticMarkup } = require('react-dom/server.node') as typeof import('react-dom/server')
const { addImagePreloadFallbackHrefs } = require('@expo/router-server/build/utils/html') as {
  addImagePreloadFallbackHrefs: (html: string) => string
}

const SRCSET = '/cover.webp?w=160 160w, /cover.webp?w=320 320w'
const SIZES = '50vw'
const documentOf = (head: string, body = '') => `<html><head>${head}</head><body>${body}</body></html>`
const preload = (attrs = '') => `<link rel="preload" as="image" imagesrcset="${SRCSET}" imagesizes="${SIZES}"${attrs}>`
const image = (src: string, sizes = SIZES, srcset = SRCSET) => `<img src="${src}" srcset="${srcset}" sizes="${sizes}">`
const hrefs = (html: string) => DomUtils.findAll((node) => node.type === 'tag' && node.name === 'link',
  parseDocument(html).children).map((node) => node.attribs.href)

describe('responsive preload fallback compatibility (#3500)', () => {
  it('uses the real React preload and preserves its responsive attributes and bytes', () => {
    const html = renderToStaticMarkup(React.createElement('html', null,
      React.createElement('head'), React.createElement('body', null,
        React.createElement('img', {
          src: '/cover.webp', srcSet: SRCSET, sizes: SIZES, loading: 'eager', fetchPriority: 'high',
        }))))
    expect(hrefs(html)).toEqual([undefined])

    const repaired = addImagePreloadFallbackHrefs(html)

    expect(hrefs(repaired)).toEqual(['/cover.webp'])
    expect(repaired.replace(' href="/cover.webp"', '')).toBe(html)
    expect(addImagePreloadFallbackHrefs(repaired)).toBe(repaired)
  })

  it.each(['/cover.webp', 'https://metravel.by/quest-cover/cover.webp?w=640&amp;v=&quot;one&quot;'])('escapes the matched src without choosing a different candidate: %s', (src) => {
    const html = documentOf(preload(), image(src))
    const repaired = addImagePreloadFallbackHrefs(html)

    expect(repaired).toBe(html.replace('<link', `<link href="${src}"`))
    expect(hrefs(repaired)).toEqual([src.replace(/&amp;/g, '&').replace(/&quot;/g, '"')])
  })

  it.each(['null', 'undefined', '', 'javascript:alert(1)', 'data:image/png;base64,abc', '//example.com/x.webp', 'https://', 'https://user:pass@example.com/x.webp'])('does not invent a fallback for unsupported src %s', (src) => {
    const html = documentOf(preload(), image(src))
    expect(addImagePreloadFallbackHrefs(html)).toBe(html)
  })

  it('requires the exact source set and sizes, and an image in the document', () => {
    for (const body of ['', image('/cover.webp', '100vw'), image('/cover.webp', SIZES, '/other.webp 1x')]) {
      const html = documentOf(preload(), body)
      expect(addImagePreloadFallbackHrefs(html)).toBe(html)
    }
  })

  it('preserves existing href, non-image links and body preloads', () => {
    const head = preload(' href="/existing.webp"') + '<link rel="preload" as="font" href="/font.woff2">'
    const html = documentOf(head, preload() + image('/cover.webp'))
    expect(addImagePreloadFallbackHrefs(html)).toBe(html)
  })

  it('ignores fake tags in scripts, comments and escaped content', () => {
    const head = `<script>const fake = '${preload()}';</script><!-- ${preload()} -->`
    const body = `<p>&lt;img src="/cover.webp" srcset="${SRCSET}" sizes="${SIZES}"&gt;</p>`
    const html = documentOf(head + preload(), body)
    expect(addImagePreloadFallbackHrefs(html)).toBe(html)
    const repaired = addImagePreloadFallbackHrefs(documentOf(head + preload(), body + image('/cover.webp')))
    expect(repaired).toBe(documentOf(head + preload().replace('<link', '<link href="/cover.webp"'), body + image('/cover.webp')))
  })

  it('matches several preloads in source order, including shared source sets with different sizes', () => {
    const second = preload().replace('imagesizes="50vw"', 'imagesizes="100vw"')
    const html = documentOf(preload() + second, image('/first.webp') + image('/second.webp', '100vw'))
    expect(hrefs(addImagePreloadFallbackHrefs(html))).toEqual(['/first.webp', '/second.webp'])
  })

  it.each(['template', 'noscript'])('ignores preload and image lookalikes in inert %s content', (tag) => {
    const inertHead = `<${tag}>${preload()}</${tag}>`
    const inertImage = `<${tag}>${image('/inert.webp')}</${tag}>`
    const unmatched = documentOf(preload(), inertImage)
    expect(addImagePreloadFallbackHrefs(unmatched)).toBe(unmatched)

    const html = documentOf(inertHead + preload(), inertImage + image('/active.webp'))
    const expected = documentOf(inertHead + preload().replace('<link', '<link href="/active.webp"'),
      inertImage + image('/active.webp'))
    expect(addImagePreloadFallbackHrefs(html)).toBe(expected)
  })

  it('resumes active matching only after all nested inert containers close', () => {
    const inert = `<template><template>${image('/inert-first.webp')}</template>${image('/inert-second.webp')}</template>`
    const html = documentOf(preload(), inert + image('/active.webp'))
    expect(hrefs(addImagePreloadFallbackHrefs(html))).toEqual(['/active.webp'])
  })

  it('carries the helper and renderer call in the committed package patch', () => {
    const patch = fs.readFileSync(path.join(__dirname, '../../patches/@expo+router-server+58.0.20.patch'), 'utf8')
    expect(patch).toContain('function addImagePreloadFallbackHrefs(html)')
    expect(patch).toContain('return (0, _html.addImagePreloadFallbackHrefs)(output)')
    expect(patch).toContain('require("htmlparser2")')
  })
})
