import { resolveAuthIntentCopy, resolveAuthIntentGroup } from '@/utils/authIntentCopy'

describe('authIntentCopy (#2898)', () => {
  it('groups guest action intents and ignores page-level ones', () => {
    expect(resolveAuthIntentGroup('calendar')).toBe('calendar')
    expect(resolveAuthIntentGroup(['plan-trip'])).toBe('calendar')
    expect(resolveAuthIntentGroup('save-point')).toBe('save-point')
    expect(resolveAuthIntentGroup('share-trip')).toBe('author')
    expect(resolveAuthIntentCopy('add-place')).toMatchObject({
      group: 'add-place',
      title: 'Добавьте место на карту',
      subtitle: expect.stringContaining('одно место короткой заметкой с фото'),
    })
    expect(resolveAuthIntentGroup('build-pdf')).toBe('book')
    expect(resolveAuthIntentGroup('profile')).toBeNull()
    expect(resolveAuthIntentGroup(undefined)).toBeNull()
  })

  it('describes a new trip only when planner navigation supplies the blank create return path', () => {
    const redirect = '/trips/plan/create?planner_source=navigation'
    expect(resolveAuthIntentCopy('plan-trip', undefined, redirect)).toMatchObject({
      group: 'new-trip',
      title: 'Для создания поездки нужен аккаунт',
    })
    expect(resolveAuthIntentCopy('plan-trip', 'Нарочь', '/trips/plan/create?planner_source=article&title=Нарочь')?.title)
      .toBe('Сохраните «Нарочь» в план')
    expect(resolveAuthIntentCopy('plan-trip', undefined, redirect + '&draft=1')?.group).toBe('calendar')
    expect(resolveAuthIntentCopy('calendar', undefined, redirect)?.group).toBe('calendar')
    expect(resolveAuthIntentCopy('plan-trip', undefined, 'https://example.test' + redirect)?.group).toBe('calendar')
  })

  it('explains the undated article save without changing generic calendar or planner copy', () => {
    const article = resolveAuthIntentCopy('calendar', 'Величка', '/pl/travels/wieliczka?from=search')
    expect(article?.subtitle).toContain('«Хочу поехать» без даты')
    expect(article?.subtitle).toContain('позже в календаре')
    expect(resolveAuthIntentCopy('calendar', undefined, '/calendar')?.subtitle).not.toContain('без даты')
    expect(resolveAuthIntentCopy('plan-trip', 'Величка', '/travels/wieliczka')?.subtitle).not.toContain('без даты')
  })

  it('explains why login opens from the public profile message action', () => {
    expect(resolveAuthIntentCopy('message-author')).toMatchObject({
      group: 'message-author',
      title: 'Войдите, чтобы написать автору',
    })
  })

  it('uses place copy rather than trip favourites for the save-point intent (#3806)', () => {
    expect(resolveAuthIntentCopy('save-point', 'Старый замок')).toEqual({
      group: 'save-point',
      title: 'Сохраните «Старый замок» в «Мои точки»',
      subtitle: 'Войдите или зарегистрируйтесь, чтобы сохранять места и возвращаться к ним позже.',
    })
    expect(resolveAuthIntentCopy('save-point')?.title).toBe('Сохраните в «Мои точки»')
  })

  it('names the item only where it makes sense, otherwise uses the group wording', () => {
    expect(resolveAuthIntentCopy('favorite', 'Нарочь')?.title).toBe('Добавьте «Нарочь» в «Хочу поехать»')
    expect(resolveAuthIntentCopy('favorite')?.title).toBe('Сохраните в «Хочу поехать»')
    expect(resolveAuthIntentCopy('share-trip', 'Нарочь')?.title).toBe('Расскажите о своей поездке')
    expect(resolveAuthIntentCopy('menu', 'Нарочь')).toBeNull()
  })
})
