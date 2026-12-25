import assert from 'node:assert/strict'
import test from 'node:test'
import { dayMetrics, dayState, formatQuantity, quantityDelta, scheduledEntries, withToday } from './day.js'
import { validState } from './validation.js'
import { createStore } from './storage.js'

// Создаёт выдуманную запись без пользовательских данных.
function entry(id, extra = {}) {
  return { id, type: 'habit', name: id, description: '', category: 'Другое', frequency: 'daily', days: [], date: '', ...extra }
}

test('Местное расписание включает ежедневные, выбранный день и точную разовую дату', () => {
  const entries = [entry('daily'), entry('friday', { frequency: 'weekly', days: [5] }), entry('monday', { frequency: 'weekly', days: [1] }), entry('once', { type: 'task', frequency: 'once', date: '2026-12-25' })]
  assert.deepEqual(scheduledEntries(entries, '2026-12-25').map(item => item.id), ['daily', 'friday', 'once'])
  assert.deepEqual(scheduledEntries(entries, '2026-12-28').map(item => item.id), ['daily', 'monday'])
})

test('Пять привычек дают 40% → 20%; задачи дают общий 57% при росте 40%', () => {
  const state = withToday({ categories: [], entries: ['h1', 'h2', 'h3', 'h4', 'h5'].map(id => entry(id)) }, '2026-12-25')
  const day = { ...dayState(state, '2026-12-25'), completed: ['h1', 'h2'] }
  assert.equal(dayMetrics(day).percent, 40)
  assert.equal(dayMetrics({ ...day, completed: ['h1'] }).percent, 20)
  const combined = { ...day, entries: [...day.entries, entry('t1', { type: 'task' }), entry('t2', { type: 'task' })], completed: ['h1', 'h2', 't1', 't2'] }
  assert.deepEqual(dayMetrics(combined, ['h3', 'h1']), { total: 5, done: 2, active: 1, waiting: 2, habitPercent: 40, percent: 57 })
})

test('Количество засчитывается строго по цели, превышение остаётся, частичное не даёт долю', () => {
  const state = { categories: [], entries: [entry('water', { quantityGoal: { target: .3, step: .1, unit: 'л' } })] }
  const current = withToday(state, '2026-12-25')
  const day = dayState(current, '2026-12-25')
  const partial = withToday({ ...current, days: { '2026-12-25': { ...day, quantities: { water: .2 } } } }, '2026-12-25')
  assert.equal(dayMetrics(dayState(partial, '2026-12-25')).percent, 0)
  assert.equal(dayMetrics(dayState(partial, '2026-12-25')).active, 1)
  const over = withToday({ ...current, days: { '2026-12-25': { ...day, quantities: { water: 1000000 } } } }, '2026-12-25')
  assert.deepEqual(over.days['2026-12-25'].completed, ['water'])
  assert.equal(over.days['2026-12-25'].quantities.water, 1000000)
  assert(validState(over))
  assert.deepEqual(withToday({ ...over, days: { '2026-12-25': { ...over.days['2026-12-25'], quantities: { water: 0 } } } }, '2026-12-25').days['2026-12-25'].completed, [])
})

test('Шаги не накапливают ошибки, поддерживают малые старые числа и ограничивают диапазон', () => {
  assert.equal(quantityDelta(quantityDelta(.1, .1, 1), .1, 1), .3)
  assert.equal(quantityDelta(.3, .1, -1), .2)
  assert.equal(quantityDelta(1.25, .25, 1), 1.5)
  assert.equal(quantityDelta(0, 2, -1), 0)
  assert.equal(quantityDelta(999999.9, .25, 1), 1000000)
  assert.equal(quantityDelta(.0000001, .0000002, 1), .0000003)
  assert.equal(formatQuantity(.0000003), '0,0000003')
})

test('Редактирование и удаление меняют только сегодня, новые сутки не переносят результаты', () => {
  const habit = entry('water', { quantityGoal: { target: 2, step: .25, unit: 'л' } })
  const snapshot = { entries: [habit], quantities: { water: 1.5 }, completed: [], priorities: [], notes: 'Мысль', extra: 'keep' }
  const initial = { categories: [], entries: [habit], days: { '2026-12-24': structuredClone(snapshot), '2026-12-25': snapshot }, extra: 'keep' }
  const edited = withToday({ ...initial, entries: [{ ...habit, quantityGoal: { target: 1, step: .5, unit: 'чашек' } }] }, '2026-12-25')
  assert.deepEqual(edited.days['2026-12-24'], initial.days['2026-12-24'])
  assert.equal(edited.days['2026-12-25'].quantities.water, 1.5)
  assert.deepEqual(edited.days['2026-12-25'].completed, ['water'])
  const tomorrow = withToday(edited, '2026-12-26')
  assert.deepEqual(tomorrow.days['2026-12-25'], edited.days['2026-12-25'])
  assert.deepEqual(tomorrow.days['2026-12-26'].completed, [])
  assert.equal(tomorrow.days['2026-12-26'].notes, '')
  assert.equal(tomorrow.days['2026-12-26'].quantities, undefined)
  const deleted = withToday({ ...edited, entries: [] }, '2026-12-25')
  assert.deepEqual(deleted.days['2026-12-24'], initial.days['2026-12-24'])
  assert.deepEqual(deleted.days['2026-12-25'].quantities, {})
  assert(validState(deleted))
  assert.equal(deleted.extra, 'keep')
})

test('Снимки, приоритеты и очистка заметки переживают перезагрузку, отказ допускает повтор', () => {
  const values = new Map()
  let fail = false
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => { if (fail) throw Error('quota'); values.set(key, value) }, removeItem: key => values.delete(key) }
  const store = createStore(storage)
  const state = withToday({ categories: [], entries: [entry('task', { type: 'task' })] }, '2026-12-25')
  state.days['2026-12-25'] = { ...state.days['2026-12-25'], completed: ['task'], priorities: ['task'], notes: 'Мысль' }
  assert(store.save('entries', state).ok)
  assert.deepEqual(createStore(storage).initial.entries, state)
  const cleared = { ...state, days: { ...state.days, '2026-12-25': { ...state.days['2026-12-25'], notes: '' } } }
  fail = true
  assert.equal(store.save('entries', cleared).ok, false)
  assert.equal(createStore(storage).initial.entries.days['2026-12-25'].notes, 'Мысль')
  fail = false
  assert(store.save('entries', cleared).ok)
  assert.equal(createStore(storage).initial.entries.days['2026-12-25'].notes, '')
  assert.deepEqual(createStore(storage).initial.entries.days['2026-12-25'].priorities, ['task'])
})
