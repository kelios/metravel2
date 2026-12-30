import { buildQuestMapFocus } from '@/utils/questMapFocus';

// 0,1° широты ≈ 11,1 км: точки строго на север от человека.
const USER = { lat: 53, lng: 27 };
const north = (km: number) => ({ coord: `${53 + km / 111.195},27` });

describe('buildQuestMapFocus (#5467)', () => {
  it('frames the person with every quest inside the radius and nothing farther', () => {
    const near = [north(10), north(30), north(49)];
    expect(buildQuestMapFocus([north(400), ...near, north(60)], USER, 50)).toEqual([{ coord: '53,27' }, ...near]);
  });

  it('does not widen the frame when only one quest is nearby', () => {
    expect(buildQuestMapFocus([north(5), north(300), north(900)], USER, 50)).toEqual([{ coord: '53,27' }, north(5)]);
  });

  it('falls back to the five nearest quests when the radius is empty', () => {
    const far = [100, 200, 300, 400, 500, 600].map(north);
    expect(buildQuestMapFocus([...far].reverse(), USER, 50)).toEqual([{ coord: '53,27' }, ...far.slice(0, 5)]);
  });

  it('skips broken coordinates and still frames the person without quests', () => {
    expect(buildQuestMapFocus([{ coord: 'x,y' }], USER, 50)).toEqual([{ coord: '53,27' }]);
  });
});
