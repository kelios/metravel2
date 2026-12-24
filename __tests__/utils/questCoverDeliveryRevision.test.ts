import { QUEST_COVER_DELIVERY_REVISION, reviseQuestCoverSrcSet, reviseQuestCoverUrl } from '@/utils/questCoverDeliveryRevision'

const ROOT = '/quest-cover/quests/123/main/fixture.webp'
const COVER = `https://metravel.by${ROOT}`

describe('#4456 stable browser cover delivery revision', () => {
  it.each([
    [ROOT, `${ROOT}?qc_rev=4`],
    [COVER, `${COVER}?qc_rev=4`],
    [`${COVER}?w=320&f=webp&q=85`, `${COVER}?w=320&f=webp&q=85&qc_rev=4`],
    [`${COVER}?surface=square&w=160`, `${COVER}?surface=square&w=160&qc_rev=4`],
    [`${COVER}?w=320&surface=`, `${COVER}?w=320&surface=&qc_rev=4`],
    [`${COVER}?surface=square&qc_rev=2&w=320&v=source`, `${COVER}?surface=square&w=320&v=source&qc_rev=4`],
    [`${COVER}?qc_rev=4&w=800`, `${COVER}?w=800&qc_rev=4`],
  ])('revises only query identity, preserving order and idempotence: %s', (input, expected) => {
    expect(QUEST_COVER_DELIVERY_REVISION).toBe('qc_rev=4')
    expect(reviseQuestCoverUrl(input)).toBe(expected)
    expect(reviseQuestCoverUrl(expected)).toBe(expected)
  })

  it.each([
    'https://other.example/quest-cover/quests/123/main/fixture.webp?w=320',
    'https://metravel.by.evil.test/quest-cover/1/a.webp',
    'https://metravel.by@evil.test/quest-cover/1/a.webp',
    'https://foo.metravel.by/quest-cover/1/a.webp',
    'http://metravel.by/quest-cover/1/a.webp',
    '//metravel.by/quest-cover/1/a.webp',
    '/gallery/quest-cover/fixture.webp', '/quest-step-image/1/fixture.webp',
    '/quest-poster/1/fixture.webp', '/assets/quest-cover/1/fixture.webp',
    '/quest-cover/../bad.webp', '/quest-cover/a/./bad.webp', '/quest-cover//bad.webp',
    '/quest-cover/a%20b.webp', '/quest-cover/1/a.webp#old',
    `${COVER}?surface=Square&w=320`, `${COVER}?SURFACE=square&w=320`,
    `${COVER}?surface=square&surface=&w=320`, `${COVER}?w=320&w=640`,
    `${COVER}?w=320&surface=squ%61re`, `${COVER}?w=320&nocache=1`,
    `${COVER}?X-Amz-Signature=abc`, `${COVER}?token=private`, `${COVER}?access_token=private`,
    `${COVER}?w=320&unknown=foo`, `${COVER}?surface=square`, `${COVER}?surface=square&w=0`,
    `${COVER}?w=-1`, `${COVER}?w=abc`, `${COVER}?w=0`, `${COVER}?w=1.5`, `${COVER}?w=`,
    `${COVER}?w=320&h=-2`, `${COVER}?w=320&dpr=0`, `${COVER}?w=9007199254740992`,
    `${COVER}?qc_rev=2&qc_rev=4`, `${COVER}?QC_REV=4`, `${COVER}?qc_rev=bad`,
    `${COVER}?w=320&&surface=square`, `${COVER}?surface`,
    'blob:https://metravel.by/quest-cover/1/a.webp', 'data:image/webp;base64,abc',
  ])('does not alter a foreign, unrelated, signed, debug or noncanonical address: %s', (url) => {
    expect(reviseQuestCoverUrl(url)).toBe(url)
  })

  it('preserves srcset spacing, descriptor, order and foreign candidates', () => {
    const srcSet = ` ${ROOT}?surface=square&w=160 160w,  ${COVER}?surface=square&w=320 320w, https://other.example/x.webp 640w `
    const expected = ` ${ROOT}?surface=square&w=160&qc_rev=4 160w,  ${COVER}?surface=square&w=320&qc_rev=4 320w, https://other.example/x.webp 640w `
    expect(reviseQuestCoverSrcSet(srcSet)).toBe(expected)
    expect(reviseQuestCoverSrcSet(expected)).toBe(expected)
    expect(reviseQuestCoverSrcSet(`${COVER} .5x, ${COVER}?w=640 1.5x`)).toBe(`${COVER}?qc_rev=4 .5x, ${COVER}?w=640&qc_rev=4 1.5x`)
  })

  it('does not reinterpret opaque or malformed srcsets', () => {
    for (const srcSet of [`data:image/png;base64,AAAA 1x, ${ROOT} 2x`, `${ROOT}, /foo.webp 2x`, `${ROOT} 320w,`,
      `${ROOT} 0w`, `${ROOT} 1.5w`, `${ROOT} 0x`, `${ROOT} -1x`, `${ROOT} 1.0w`, `${ROOT} 1e1w`,
      `${ROOT} 320w, ${COVER} 2x`, `${ROOT} 160w, ${COVER} 0160w`, `${ROOT} 1x, ${COVER} 1.0x`,
      `${ROOT} .5x, ${COVER} 5e-1x`, `${ROOT} 1e500x`, `${ROOT} 9007199254740992w`]) {
      expect(reviseQuestCoverSrcSet(srcSet)).toBe(srcSet)
    }
  })
})
