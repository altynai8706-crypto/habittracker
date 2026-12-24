import assert from 'node:assert/strict'
import test from 'node:test'
import { createStore, keys } from './storage.js'
import { validState } from './validation.js'
import { localDate, shiftDate, validDate, weekStart } from './dates.js'

// Создаёт изолированную модель localStorage с управляемым отказом записи.
function memoryStorage(values = {}) {
  const items = new Map(Object.entries(values))
  return {
    fail: false,
    getItem(key) { return items.get(key) ?? null },
    setItem(key, value) { if (this.fail) throw Error('Quota'); items.set(key, value) },
    removeItem(key) { if (this.fail) throw Error('Denied'); items.delete(key) },
  }
}

test('Чистый запуск ничего не записывает и не создаёт учебных данных', () => {
  const storage = memoryStorage()
  const store = createStore(storage)
  assert.deepEqual(store.initial.entries, { categories: [], entries: [] })
  assert.equal(storage.getItem(keys.entries), null)
  assert.equal(storage.getItem(keys.appearance), null)
  assert.equal(store.error, '')
})

test('Профиль переживает перезагрузку и сохраняет неизвестные поля и историю', () => {
  const original = { version: 2, name: 'Тест', extra: { future: true }, moods: { '2026-12-24': 0 }, started: { '2026-12-24': ['habit-1'] } }
  const entries = { categories: [], entries: [], extra: 'untouched' }
  const storage = memoryStorage({ [keys.appearance]: JSON.stringify(original), [keys.entries]: JSON.stringify(entries) })
  const store = createStore(storage)
  assert.equal(store.save('appearance', { ...store.initial.appearance, name: 'Новое имя', moods: { ...original.moods, '2026-12-25': 4 } }).ok, true)
  const loaded = createStore(storage)
  assert.equal(loaded.initial.appearance.name, 'Новое имя')
  assert.deepEqual(loaded.initial.appearance.extra, original.extra)
  assert.deepEqual(loaded.initial.appearance.started, original.started)
  assert.deepEqual(loaded.initial.appearance.moods, { '2026-12-24': 0, '2026-12-25': 4 })
  assert.equal(storage.getItem(keys.entries), JSON.stringify(entries))
})

test('Откат журнала предшествует загрузке и возвращает точные исходные строки', () => {
  const before = { entries: '{"categories":[],"entries":[]}', appearance: '{"version":2,"name":"До замены"}' }
  const previousBefore = '{"version":1,"data":{"entries":null,"appearance":null}}'
  const storage = memoryStorage({ [keys.entries]: 'partial', [keys.appearance]: 'partial', [keys.previous]: 'partial', [keys.pending]: JSON.stringify({ version: 1, before, previousBefore }) })
  const store = createStore(storage)
  assert.equal(store.error, '')
  assert.equal(store.initial.appearance.name, 'До замены')
  assert.equal(storage.getItem(keys.entries), before.entries)
  assert.equal(storage.getItem(keys.previous), previousBefore)
  assert.equal(storage.getItem(keys.pending), null)
})

test('Ошибка частичного отката оставляет журнал для следующего запуска', () => {
  const before = { entries: '{"categories":[],"entries":[]}', appearance: '{"version":2,"name":"Исходное имя"}' }
  const journal = JSON.stringify({ version: 1, before, previousBefore: null })
  const storage = memoryStorage({ [keys.pending]: journal, [keys.entries]: 'partial' })
  const originalSetItem = storage.setItem.bind(storage)
  storage.setItem = (key, value) => {
    if (key === keys.appearance) throw Error('Quota during rollback')
    originalSetItem(key, value)
  }
  const store = createStore(storage)
  assert.equal(store.blocked.appearance, true)
  assert.equal(store.blocked.entries, true)
  assert.equal(storage.getItem(keys.pending), journal)
  assert.equal(storage.getItem(keys.entries), before.entries)
  storage.setItem = originalSetItem
  assert.equal(createStore(storage).error, '')
  assert.equal(storage.getItem(keys.pending), null)
  assert.equal(storage.getItem(keys.appearance), before.appearance)
})

test('Повреждённые данные не перезаписываются; независимый профиль доступен', () => {
  const storage = memoryStorage({ [keys.entries]: 'broken' })
  const store = createStore(storage)
  assert.equal(store.blocked.entries, true)
  assert.equal(store.save('entries', { categories: [], entries: [] }).ok, false)
  assert.equal(store.save('appearance', store.initial.appearance).ok, true)
  assert.equal(storage.getItem(keys.entries), 'broken')
  storage.setItem(keys.appearance, '{"version":999}')
  const broken = createStore(storage)
  assert.equal(broken.blocked.appearance, true)
  assert.equal(broken.save('appearance', broken.initial.appearance).ok, false)
  assert.equal(storage.getItem(keys.appearance), '{"version":999}')
})

test('Отказ сохранения допускает повтор без ложного успеха', () => {
  const storage = memoryStorage()
  const store = createStore(storage)
  const next = { ...store.initial.appearance, name: 'Черновик' }
  storage.fail = true
  assert.equal(store.save('appearance', next).ok, false)
  assert.equal(storage.getItem(keys.appearance), null)
  storage.fail = false
  assert.equal(store.save('appearance', next).ok, true)
})

test('Две вкладки, изменение записей и новый журнал блокируют устаревшую запись', () => {
  const storage = memoryStorage()
  const first = createStore(storage)
  const stale = createStore(storage)
  assert.equal(first.save('appearance', { ...first.initial.appearance, name: 'Первая' }).ok, true)
  assert.equal(stale.save('appearance', { ...stale.initial.appearance, name: 'Вторая' }).ok, false)
  assert.equal(createStore(storage).initial.appearance.name, 'Первая')
  const entriesStale = createStore(storage)
  storage.setItem(keys.entries, '{"categories":[],"entries":[]}')
  assert.equal(entriesStale.save('appearance', entriesStale.initial.appearance).ok, false)
  const pendingStale = createStore(storage)
  storage.setItem(keys.pending, '{}')
  assert.equal(pendingStale.save('appearance', pendingStale.initial.appearance).ok, false)
})

test('Отказ чтения и некорректный журнал блокируют обе группы без очистки', () => {
  const unavailable = createStore({ getItem() { throw Error('Denied') } })
  assert.equal(unavailable.blocked.entries, true)
  assert.equal(unavailable.save('appearance', unavailable.initial.appearance).ok, false)
  const storage = memoryStorage({ [keys.pending]: '{}', [keys.entries]: 'untouched' })
  assert.equal(createStore(storage).blocked.appearance, true)
  assert.equal(storage.getItem(keys.entries), 'untouched')
  assert.equal(storage.getItem(keys.pending), '{}')
})

test('Старая количественная история и длинные названия принимаются без пересчёта', () => {
  const entry = { id: 'water', type: 'habit', name: 'В'.repeat(150), description: '', category: 'Здоровье', frequency: 'daily', days: [], quantityGoal: { target: 0.3, unit: 'л' } }
  const value = { categories: [], entries: [entry], days: { '2026-12-24': { entries: [entry], notes: '', completed: ['water'], priorities: [], quantities: { water: 0.3 } } } }
  assert.equal(validState(value), true)
  assert.equal(validState({ ...value, days: { '2026-12-24': { ...value.days['2026-12-24'], completed: [] } } }), false)
})

test('Календарные операции используют местные даты и реальный календарь', () => {
  assert.equal(localDate(new Date(2026, 11, 25, 0, 0)), '2026-12-25')
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01')
  assert.equal(weekStart('2026-12-27'), '2026-12-21')
  assert.equal(validDate('2026-02-29'), false)
  assert.equal(validDate('2024-02-29'), true)
})
