import path from 'node:path'

import { runNodeCli } from './cli-test-utils'

const { findViolationsInSource } = require('../../scripts/guard-link-role-href')

const lines = (src: string) => findViolationsInSource('components/x/Demo.tsx', src).map((v: { line: number }) => v.line)

// #3500: `<div role="link">` без адреса даёт краулерам `<страница>/null`.
describe('guard-link-role-href', () => {
  it('ловит роль link без href во всех формах записи', () => {
    expect(lines('<Pressable accessibilityRole="link" onPress={go} />')).toEqual([1])
    expect(lines('<Pressable\n  onPress={go}\n  accessibilityRole={"link" as any}\n/>')).toEqual([1])
    expect(lines("<View role={isWeb ? 'link' : 'button'} onClick={go}>x</View>")).toEqual([1])
    expect(lines("const p = { tabIndex: 0, role: 'link', onClick: go }")).toEqual([1])
  })

  it('пропускает элемент с href, помощником, адресным спредом или внутри Link asChild', () => {
    expect(lines('<Pressable accessibilityRole="link" href="/about" onPress={go} />')).toEqual([])
    expect(lines("<Pressable {...webLinkPressProps({ href: '/', navigate: go })} accessibilityRole=\"link\" />")).toEqual([])
    expect(lines('<Pressable {...anchorProps} accessibilityRole={linkHref ? "link" : "button"} />')).toEqual([])
    expect(lines('<Link href="/x" asChild>\n  <Pressable accessibilityRole="link" />\n</Link>')).toEqual([])
    // href получает только прямой ребёнок Link asChild.
    expect(lines('<Link href="/x" asChild>\n  <Pressable>\n    <View accessibilityRole="link" />\n  </Pressable>\n</Link>')).toEqual([3])
    expect(lines("const p = { role: 'link', href: url }")).toEqual([])
  })

  it('адресный спред — по имени целиком, а не по подстроке link', () => {
    expect(lines('<Pressable {...linkProps} accessibilityRole="link" />')).toEqual([])
    expect(lines('<Pressable {...linkProps(href)} accessibilityRole="link" />')).toEqual([])
    expect(lines('<Pressable {...linkStyle} accessibilityRole="link" />')).toEqual([1])
  })

  // #3667: «Ещё по запросу» на /search держал роль в константе модуля и проходил мимо guard.
  it('разбирает роль из константы модуля, но не из локальной константы функции', () => {
    expect(lines("const LINK_ROLE = IS_WEB ? ('link' as const) : ('button' as const);\n<Pressable accessibilityRole={LINK_ROLE} onPress={go} />")).toEqual([2])
    expect(lines("const LINK_ROLE = IS_WEB ? 'link' : 'button';\n<Pressable {...linkProps(href)} accessibilityRole={LINK_ROLE} />")).toEqual([])
    expect(lines("function Item() {\n  const role = isNative ? 'link' : 'button'\n  return <Pressable accessibilityRole={role} onPress={go} />\n}")).toEqual([])
  })

  it('считает вызов UnifiedTravelCard и TabTravelCard без webHref долгом вызывающего', () => {
    expect(lines('<UnifiedTravelCard title={t} onPress={go} />')).toEqual([1])
    expect(lines('<UnifiedTravelCard\n  webNavigationOwner={isWeb ? "external" : undefined}\n/>')).toEqual([1])
    expect(lines('<UnifiedTravelCard title={t} onPress={go} webHref={href} />')).toEqual([])
    expect(lines('<UnifiedTravelCard title={t} webNavigationOwner="external" />')).toEqual([])
    expect(lines('<UnifiedTravelCard title={t} {...cardProps} />')).toEqual([])
    expect(lines('<TabTravelCard item={item} onPress={go} />')).toEqual([1])
    expect(lines('<TabTravelCard item={item} onPress={go} webHref={item.url || undefined} />')).toEqual([])
  })

  it('не трогает другие роли и упоминания слова link', () => {
    expect(lines('<Pressable accessibilityRole="button" onPress={go} />')).toEqual([])
    expect(lines("const kind = 'link'\n// role=\"link\" в комментарии")).toEqual([])
  })

  it('реальное дерево проходит без исключений (#3511)', () => {
    const result = runNodeCli([path.join(__dirname, '../../scripts/guard-link-role-href.js')])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('guard-link-role-href: OK')
  })
})
