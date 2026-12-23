describe('quest count model dependencies (#5329)', () => {
  it('can classify a real final task without loading the answer-check transport', () => {
    jest.isolateModules(() => {
      jest.doMock('@/api/questAnswerCheck', () => {
        throw new Error('answer-check transport must not be loaded by count model')
      })
      try {
        const { buildQuestCountModel } = require('@/utils/questCountModel') as typeof import('@/utils/questCountModel')
        expect(buildQuestCountModel([
          { pointRole: 'required' },
          { pointRole: 'final', answerInput: { mode: 'checked' } },
        ]).progressTotal).toBe(2)
      } finally {
        jest.dontMock('@/api/questAnswerCheck')
      }
    })
  })
})
