import { resources } from '@/i18n/resources'

const undo = 'components.article.ArticleEditor.otmenit_91e1ab0e'
const redo = 'components.article.ArticleEditor.povtorit_fa300408'
const deletePhoto = 'components.travel.gallery.DeleteAction.udalit_foto_0125fa97'

describe('article editor history labels', () => {
  it('names undo and redo, not cancel and repeat', () => {
    expect(resources.en.shared[undo]).toBe('Undo')
    expect(resources.en.shared[redo]).toBe('Redo')
    expect(resources.pl.shared[undo]).toBe('Cofnij')
    expect(resources.pl.shared[redo]).toBe('Ponów')
    // BE «Адмяніць» — отмена правки, не «Скасаваць» (отмена диалога).
    // «Паўтарыць» — повтор действия, штатный redo.
    expect(resources.be.shared[undo]).toBe('Адмяніць')
    expect(resources.be.shared[redo]).toBe('Паўтарыць')
    // UK «Скасувати» / «Повторити» — undo/redo в интерфейсе редактора.
    expect(resources.uk.shared[undo]).toBe('Скасувати')
    expect(resources.uk.shared[redo]).toBe('Повторити')
    expect(resources.ru.shared[undo]).toBe('Отменить')
    expect(resources.ru.shared[redo]).toBe('Повторить')
  })

  it('reuses the web gallery delete-photo name in every locale', () => {
    expect(resources.ru.travel[deletePhoto]).toBe('Удалить фото')
    expect(resources.be.travel[deletePhoto]).toBe('Выдаліць фота')
    expect(resources.uk.travel[deletePhoto]).toBe('Видалити фото')
    expect(resources.pl.travel[deletePhoto]).toBe('Usuń zdjęcie')
    expect(resources.en.travel[deletePhoto]).toBe('Delete photo')
  })
})
