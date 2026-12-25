import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { backupLimit, parseBackup, stringifyBackup } from './backup.js'
import { createStore, keys } from './storage.js'
import { builtInCategories } from './validation.js'
import { weekStart } from './dates.js'

// Создаёт изолированное хранилище с отказом на выбранной операции изменения.
function memoryStorage(data = {}) {
  const values = new Map(Object.entries(data))
  return {
    values, count: 0, failAt: 0, persistent: false,
    getItem(key) { return values.get(key) ?? null },
    touch() { this.count += 1; if (this.count === this.failAt || (this.persistent && this.failAt > 0 && this.count >= this.failAt)) throw Error('Quota') },
    setItem(key, value) { this.touch(); values.set(key, value) },
    removeItem(key) { this.touch(); values.delete(key) },
  }
}

// Готовит выдуманные данные со всеми переносимыми группами и удалённой привычкой.
function backupFixture() {
  const water = { id: 'water', name: 'Вода', type: 'habit', description: 'Описание', category: 'Своя', frequency: 'daily', days: [], date: '', quantityGoal: { target: 1.5, step: .25, unit: 'л' } }
  const task = { id: 'task', name: 'Задача', type: 'task', description: '', category: 'Работа и бизнес', frequency: 'once', days: [], date: '2026-12-24' }
  return {
    entries: { categories: ['Своя'], entries: [water], extra: { keep: true }, days: { '2026-12-24': { entries: [water, task], quantities: { water: 1.75 }, completed: ['water', 'task'], priorities: ['task'], notes: 'Заметка\nВторая строка' } }, reflections: { '2026-12-21': { win: 'Победа', worked: 'Получилось', improve: 'Попробовать' } } },
    appearance: { version: 2, name: 'Тестовый профиль', theme: 'dark', photo: 'data:image/jpeg;base64,YWJj', moods: { '2026-12-24': 4 }, started: { '2026-12-24': ['water'] }, categoryStyles: { 'Своя': { color: 'mint', icon: 'drop' } }, extra: 'keep' },
  }
}

// Возвращает точные строки двух основных групп тестовой копии.
function rawPair(data) {
  return { [keys.entries]: JSON.stringify(data.entries), [keys.appearance]: JSON.stringify(data.appearance) }
}

test('Старая копия → React → старая копия сохраняет все группы и неизвестные поля', () => {
  const context = { window: {}, localStorage: memoryStorage(), Date, builtInCategories, weekStart }
  vm.createContext(context)
  vm.runInContext(readFileSync(new URL('../../../backup.js', import.meta.url), 'utf8'), context)
  const source = readFileSync(new URL('../../../script.js', import.meta.url), 'utf8')
  // Использует настоящие валидаторы старой страницы, не их тестовую копию.
  const names = ['validAppearance', 'validPhoto', 'validDate', 'validQuantityNumber', 'validQuantityGoal', 'validDayQuantities', 'validState', 'validHistory', 'validReflections']
  vm.runInContext(names.map(name => source.match(new RegExp(`  function ${name}\\([^]*?\\n  }`))[0]).join('\n'), context)
  const fixture = backupFixture()
  const raw = { entries: JSON.stringify(fixture.entries), appearance: JSON.stringify(fixture.appearance) }
  const oldText = context.window.MyDayBackup.stringify(raw, context.validState, context.validAppearance)
  assert.deepEqual(parseBackup(oldText), fixture)
  const oldResult = context.window.MyDayBackup.parse(stringifyBackup(parseBackup(oldText)), context.validState, context.validAppearance)
  assert.deepEqual(JSON.parse(JSON.stringify(oldResult)), raw)
  const storage = memoryStorage()
  const store = createStore(storage)
  assert(store.replaceBackup(parseBackup(oldText), store.snapshot()).ok)
  const reloaded = createStore(storage)
  assert.deepEqual(reloaded.initial.entries, fixture.entries)
  assert.deepEqual(reloaded.readBackup(), fixture)
})

test('Неверные формат, версия, дата, ссылки, количества и размер отклоняются без записи', () => {
  const fixture = backupFixture()
  const storage = memoryStorage(rawPair(fixture))
  const store = createStore(storage)
  const before = [...storage.values]
  const text = stringifyBackup(fixture)
  assert.throws(() => parseBackup('{broken'))
  assert.throws(() => parseBackup(text.replace('"version": 1', '"version": 99')))
  assert.throws(() => parseBackup(text.replace('my-day-backup', 'other')))
  assert.throws(() => parseBackup('Я'.repeat(backupLimit / 2 + 1)))
  for (const mutate of [
    value => { value.entries.days['2026-12-24'].completed = ['task'] },
    value => { value.entries.days['2026-12-24'].quantities.water = -1 },
    value => { value.entries.days['2026-12-24'].priorities = ['water'] },
    value => { value.entries.days['2026-12-24'].completed.push('missing') },
    value => { value.entries.days['2026-02-30'] = value.entries.days['2026-12-24'] },
    value => { value.appearance.moods['2026-12-24'] = 5 },
  ]) {
    const next = structuredClone(fixture)
    mutate(next)
    assert.throws(() => stringifyBackup(next))
    assert.equal(store.replaceBackup(next, store.snapshot()).ok, false)
  }
  assert.deepEqual([...storage.values], before)
  assert.equal(storage.count, 0)
})

test('Экспорт включает только основные ключи; точка после F5 обменивается с текущими данными', () => {
  const original = backupFixture()
  const next = { entries: { categories: [], entries: [] }, appearance: null }
  const storage = memoryStorage({ ...rawPair(original), unrelated: 'keep' })
  const store = createStore(storage)
  assert.deepEqual(parseBackup(stringifyBackup(store.readBackup())), original)
  assert(store.replaceBackup(next, store.snapshot()).ok)
  const reopened = createStore(storage)
  assert.deepEqual(reopened.previousBackup(), original)
  assert(reopened.replaceBackup(reopened.previousBackup(), reopened.snapshot()).ok)
  assert.deepEqual(createStore(storage).readBackup(), original)
  assert.deepEqual(createStore(storage).previousBackup(), next)
  assert.equal(storage.getItem('unrelated'), 'keep')
  assert.equal(storage.getItem(keys.pending), null)
})

test('Частичный отказ на каждом шаге замены восстанавливает исходные строки и прежнюю точку', () => {
  for (let failAt = 1; failAt <= 5; failAt += 1) {
    const storage = memoryStorage({ ...rawPair(backupFixture()), [keys.previous]: 'previous raw', unrelated: 'keep' })
    const before = [...storage.values].sort()
    const store = createStore(storage)
    storage.failAt = failAt
    assert.equal(store.replaceBackup({ entries: null, appearance: null }, store.snapshot()).ok, false)
    assert.deepEqual([...storage.values].sort(), before, `Отказ ${failAt}`)
    assert.equal(store.save('appearance', { version: 2 }).ok, true)
  }
})

test('Отказ отката сохраняет журнал, блокирует запись и восстанавливается до чтения после F5', () => {
  for (let failAt = 2; failAt <= 5; failAt += 1) {
    const storage = memoryStorage(rawPair(backupFixture()))
    const before = [...storage.values].sort()
    const store = createStore(storage)
    storage.failAt = failAt
    storage.persistent = true
    assert.equal(store.replaceBackup({ entries: null, appearance: null }, store.snapshot()).ok, false)
    assert.notEqual(storage.getItem(keys.pending), null)
    assert.equal(store.save('entries', { entries: [], categories: [] }).ok, false)
    storage.failAt = 0
    assert.equal(createStore(storage).error, '')
    assert.deepEqual([...storage.values].sort(), before)
  }
})

test('Конфликт вкладок, изменение после подтверждения и повреждённая точка запрещают замену', () => {
  const storage = memoryStorage(rawPair(backupFixture()))
  const store = createStore(storage)
  const stale = store.snapshot()
  assert(store.save('appearance', { version: 2, name: 'Новое имя' }).ok)
  assert.equal(store.replaceBackup({ entries: null, appearance: null }, stale).ok, false)
  const current = createStore(storage)
  const expected = current.snapshot()
  storage.setItem(keys.previous, 'broken')
  assert.throws(() => current.previousBackup())
  assert.equal(current.replaceBackup({ entries: null, appearance: null }, expected).ok, false)
  const other = createStore(storage)
  assert(other.save('appearance', { version: 2, name: 'Другая вкладка' }).ok)
  assert.throws(() => current.readBackup(), /другой вкладке/)
  assert.equal(current.replaceBackup({ entries: null, appearance: null }, expected).ok, false)
})

test('Отсутствующие необязательные поля и обе пустые группы совместимы', () => {
  const data = { entries: { categories: [], entries: [] }, appearance: { version: 2 } }
  assert.deepEqual(parseBackup('\uFEFF' + stringifyBackup(data)), data)
  assert.deepEqual(parseBackup(stringifyBackup({ entries: null, appearance: null })), { entries: null, appearance: null })
  const storage = memoryStorage({ [keys.entries]: '{broken' })
  const blocked = createStore(storage)
  assert.throws(() => blocked.readBackup())
  assert.equal(blocked.replaceBackup(data, {}).ok, false)
  assert.equal(storage.getItem(keys.entries), '{broken')
})
