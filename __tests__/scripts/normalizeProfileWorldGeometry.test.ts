import fs from 'node:fs'
import path from 'node:path'

const { normalizeGeometryJson } = require('../../scripts/normalize-profile-world-geometry') as {
  normalizeGeometryJson: (source: string) => string
}

describe('profile world geometry lossless formatting', () => {
  it('only removes integer fractional notation from SVG path data', () => {
    const source = JSON.stringify({
      XX: { d: 'M12.0,-0.0L-12.0,12.01ZM0.0,1.0Z', cx: 12, cy: -12, name: 'Keep .0 & < >' },
      YY: { d: '', cx: 0, cy: 12, name: 'Centroid only' },
    })
    expect(normalizeGeometryJson(source)).toBe(
      source.replace('M12.0,-0.0L-12.0,12.01ZM0.0,1.0Z', 'M12,-0L-12,12.01ZM0,1Z'),
    )
  })

  it('rejects unknown path grammar rather than altering geometry', () => {
    expect(() => normalizeGeometryJson('{"XX":{"d":"M1.0,2.0C2,3 4,5 6,7Z"}}')).toThrow('Unsupported SVG path token')
  })

  it('leaves the checked-in geometry byte-identical after formatting again', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '../../components/screens/profile/worldMap/worldGeometry.json'), 'utf8')
    const rows = Object.values(JSON.parse(source)) as { d: string }[]
    expect(rows.length).toBe(245)
    expect(rows.filter(({ d }) => d.length).length).toBe(175)
    expect(normalizeGeometryJson(source)).toBe(source)
  })
})
