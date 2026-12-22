const { collectButtonGroups, evaluateGuard, scanButtonGroups, BASELINE, EXCEPTIONS } = require('@/scripts/guard-button-groups')

const groupsOf = (source: string) => collectButtonGroups(source, 'components/demo/Demo.tsx')

// Гейт правила «соседние кнопки раскладывает ui/ButtonGroup» (семейство
// MOBILE-BUTTON-STACK-001, `docs/DESIGN_SYSTEM.md` → «Группа действий»).
describe('guard-button-groups', () => {
  it('репозиторий зелёный, а исключения названы с причиной', () => {
    expect(evaluateGuard(scanButtonGroups(process.cwd()))).toEqual([])
    for (const entry of Object.values(EXCEPTIONS) as { groups: number; reason: string }[]) {
      expect(entry.groups).toBeGreaterThan(0)
      expect(entry.reason.trim().length).toBeGreaterThan(20)
    }
    for (const count of Object.values(BASELINE) as number[]) expect(count).toBeGreaterThan(0)
  })

  it('негативная проба: две кнопки в собственном контейнере экрана — группа', () => {
    const groups = groupsOf(`
      export const S = () => (
        <View style={styles.actionsColumn}>
          <Button label="Отмена" variant="ghost" fullWidth />
          <Button label="Сохранить" fullWidth />
        </View>
      )
    `)
    expect(groups).toEqual([{ line: 3, parent: 'View', buttons: 2 }])
  })

  it('условные кнопки считаются: `cond && <Button/>` и ветки тернарного', () => {
    expect(groupsOf(`
      const a = (
        <View>
          {canDelete && <Button label="Удалить" variant="danger" />}
          {saved ? <Button label="Готово" /> : <Button label="Сохранить" />}
        </View>
      )
    `)).toHaveLength(1)
    // Взаимоисключающие ветки — это одна кнопка на экране, а не группа.
    expect(groupsOf(`
      const a = <View>{saved ? <Button label="Готово" /> : <Button label="Сохранить" />}</View>
    `)).toEqual([])
  })

  it('кнопка под другим именем импорта — та же кнопка, чужой модуль — нет', () => {
    const source = (module: string) => `
      import UIButton from '${module}'
      const a = <View><UIButton label="Отмена" /><UIButton label="Сохранить" /></View>
    `
    expect(groupsOf(source('@/components/ui/Button'))).toEqual([{ line: 3, parent: 'View', buttons: 2 }])
    expect(groupsOf(source('@/components/demo/PillLink'))).toEqual([])
  })

  it('кнопки внутри фрагмента считает ближайший JSX-родитель, один раз', () => {
    const groups = groupsOf(`
      const a = (
        <View>
          {open && (
            <>
              <Button label="Отмена" />
              <Button label="Сохранить" />
            </>
          )}
          <Button label="Ещё" />
        </View>
      )
    `)
    expect(groups).toEqual([{ line: 3, parent: 'View', buttons: 3 }])
  })

  it('ButtonGroup, одиночная кнопка и кнопки в разных контейнерах проходят', () => {
    expect(groupsOf(`
      const a = (
        <View>
          <ButtonGroup>
            <Button label="Отмена" variant="ghost" />
            <Button label="Сохранить" />
          </ButtonGroup>
          <View><Button label="Отправить" fullWidth /></View>
          <View><Button label="Назад" /></View>
        </View>
      )
    `)).toEqual([])
  })

  it('новая группа в чистом файле и рост долга в пришпиленном файле роняют гейт', () => {
    const found = {
      'components/demo/New.tsx': [{ line: 10, parent: 'View', buttons: 2 }],
      'components/demo/Debt.tsx': [
        { line: 5, parent: 'View', buttons: 2 },
        { line: 40, parent: 'View', buttons: 3 },
      ],
    }
    const violations = evaluateGuard(found, { exceptions: {}, baseline: { 'components/demo/Debt.tsx': 1 } })
    expect(violations).toHaveLength(2)
    expect(violations.join('\n')).toContain('components/demo/New.tsx:10')
    expect(violations.join('\n')).toContain('разрешено 1')
  })

  it('молча снятый долг и исключение без причины роняют гейт', () => {
    const violations = evaluateGuard({}, {
      exceptions: { 'components/demo/Gone.tsx': { groups: 1, reason: '' } },
      baseline: { 'components/demo/Migrated.tsx': 2 },
    })
    expect(violations.join('\n')).toContain('components/demo/Migrated.tsx: записано 2 групп, в коде 0')
    expect(violations.join('\n')).toContain('components/demo/Gone.tsx: исключению нужны')
  })
})
