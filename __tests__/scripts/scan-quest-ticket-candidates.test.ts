/** @jest-environment node */
const { scanTicketCandidates } = require('../../scripts/scan-quest-ticket-candidates')

const museum = (stepId: string, role: string) => ({
  step_id: stepId, title: stepId, point_role: role, poi_info: { is_museum: true, ticket_price: '10 PLN' },
})

describe('scan-quest-ticket-candidates (#3822)', () => {
  it('lists an untagged quest whose required or final stop is a museum', () => {
    const { candidates, tagged } = scanTicketCandidates([
      { id: 1, quest_id: 'castle', title: 'Замок', tags: { castle: true }, steps: [museum('hall', 'required'), museum('tower', 'final')] },
      { id: 2, quest_id: 'cafe-only', title: 'Кафе', tags: [], steps: [museum('cafe', 'optional')] },
      { id: 3, quest_id: 'street', title: 'Улица', tags: [], steps: [{ step_id: 'gate', title: 'gate', point_role: 'required', poi_info: { is_museum: false } }] },
    ])
    expect(candidates.map((row: { quest_id: string }) => row.quest_id)).toEqual(['castle'])
    expect(candidates[0].stops.map((stop: { step_id: string }) => stop.step_id)).toEqual(['hall', 'tower'])
    expect(tagged).toEqual([])
  })

  it('reports an already tagged quest separately, in either tag shape', () => {
    const { candidates, tagged } = scanTicketCandidates([
      { id: 4, quest_id: 'map-shape', title: 'A', tags: { 'ticket-required': true }, steps: [museum('a', 'required')] },
      { id: 5, quest_id: 'list-shape', title: 'B', tags: ['ticket-required'], steps: [] },
      { id: 6, quest_id: 'switched-off', title: 'C', tags: { 'ticket-required': false }, steps: [museum('c', 'required')] },
    ])
    expect(tagged.map((row: { quest_id: string }) => row.quest_id)).toEqual(['map-shape', 'list-shape'])
    expect(candidates.map((row: { quest_id: string }) => row.quest_id)).toEqual(['switched-off'])
  })
})
