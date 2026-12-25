import assert from 'node:assert/strict'
import test from 'node:test'
import { habitCell, habitStreak, monthDates, progressFor, trackerHabits, weekMetrics } from './history.js'
import { withToday } from './day.js'
import { shiftDate, weekStart } from './dates.js'
import { createStore } from './storage.js'

// Создаёт выдуманную привычку или задачу для проверки независимой истории.
function entry(id, extra = {}) {
  return { id, name: id, description: '', type: 'habit', category: 'Другое', frequency: 'daily', days: [], date: '', ...extra }
}

// Создаёт снимок сохранённого дня с явным планом.
function day(entries = [], completed = [], quantities = {}) {
  return { entries, completed, quantities, priorities: [], notes: '' }
}

test('Неделя взвешена по планам, будущее и неизвестные дни не входят в знаменатель', () => {
  const state = { days: {
    '2026-12-21': day([entry('one')], ['one']),
    '2026-12-22': day([entry('two'), entry('three'), entry('task', { type: 'task' })], ['task']),
    '2026-12-24': day(),
    '2026-12-26': day([entry('future')], ['future']),
  } }
  const metrics = weekMetrics(state, '2026-12-21', '2026-12-25')
  assert.equal(metrics.total, 4)
  assert.equal(metrics.done, 2)
  assert.equal(metrics.percent, 50)
  assert.equal(metrics.unknown, true)
  assert.deepEqual(metrics.days.map(day => day.status), ['planned', 'planned', 'unknown', 'empty', 'unknown', 'future', 'future'])
  assert.equal(weekMetrics({}, '2026-12-21', '2026-12-25').percent, 0)
  assert.equal(progressFor(state, '2026-12-24', '2026-12-25').label, 'Нет плана')
})

test('Серия пропускает дни без привычек и открытый сегодняшний день, прошлый пропуск завершает серию', () => {
  const habit = entry('habit')
  const task = entry('task', { type: 'task' })
  const state = { days: {
    '2026-12-25': day([habit]),
    '2026-12-24': day([habit], ['habit']),
    '2026-12-23': day([task]),
    '2026-12-22': day([habit], ['habit']),
    '2026-12-21': day([habit]),
  } }
  assert.deepEqual(habitStreak(state, '2026-12-25'), { count: 2, unknown: false })
  state.days['2026-12-25'].completed = ['habit']
  assert.deepEqual(habitStreak(state, '2026-12-25'), { count: 3, unknown: false })
  delete state.days['2026-12-21']
  assert.deepEqual(habitStreak(state, '2026-12-25'), { count: 3, unknown: true })
  assert.deepEqual(habitStreak({}, '2026-12-25'), { count: 0, unknown: true })
})

test('Трекер сохраняет удалённую привычку и исходные количество, название, единицу и цель', () => {
  const habit = entry('water', { name: 'Вода прежде', quantityGoal: { target: 2, unit: 'л', step: .25 } })
  const state = { categories: [], entries: [habit, entry('task', { type: 'task' })], days: { '2026-12-24': day([habit], [], { water: 1.5 }) } }
  const before = structuredClone(state.days['2026-12-24'])
  const edited = withToday({ ...state, entries: [{ ...habit, name: 'Новое имя', quantityGoal: { target: 1, unit: 'чашки', step: .5 } }] }, '2026-12-25')
  const deleted = withToday({ ...edited, entries: [] }, '2026-12-25')
  const dates = Array.from({ length: 21 }, (_, index) => shiftDate('2026-12-25', index - 20))
  assert.deepEqual(deleted.days['2026-12-24'], before)
  assert.deepEqual(trackerHabits(deleted, dates).map(entry => entry.id), ['water'])
  assert.equal(habitCell(deleted, '2026-12-24', 'water').label, 'Вода прежде: Не отмечено · 1,5 из 2 л')
  assert.equal(habitCell(deleted, '2026-12-25', 'water').symbol, '—')
  assert.equal(habitCell(deleted, '2026-12-23', 'water').symbol, '?')
  assert.equal(habitCell({ days: { '2026-12-24': day([habit], ['water'], { water: 2.25 }) } }, '2026-12-24', 'water').quantity, '2,25 из 2 л')
  assert.deepEqual(trackerHabits({ entries: [entry('task', { type: 'task' })] }, dates), [])
})

test('Местные календарные периоды проходят границы года, месяца и високосный февраль', () => {
  assert.equal(weekStart('2027-01-01'), '2026-12-28')
  assert.equal(monthDates('2028-02-01').length, 29)
  assert.equal(monthDates('2027-02-01').length, 28)
  assert.equal(monthDates('2026-12-01').at(-1), '2026-12-31')
  assert.equal(monthDates('9999-12-01').at(-1), '9999-12-31')
})

test('Рефлексии недель, очистка и история переживают загрузку; отказ и конфликт не заменяют сохранённый текст', () => {
  const values = new Map()
  let fail = false
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => { if (fail) throw Error('quota'); values.set(key, value) }, removeItem: key => values.delete(key) }
  const store = createStore(storage)
  const fields = { win: 'Победа', worked: 'Получилось', improve: 'Попробовать' }
  const initial = { categories: [], entries: [], days: { '2026-12-24': day() }, reflections: { '2026-12-21': fields } }
  assert(store.save('entries', initial).ok)
  const draft = { ...initial, reflections: { ...initial.reflections, '2026-12-14': { ...fields, win: 'Прошлая неделя' } } }
  fail = true
  assert.equal(store.save('entries', draft).ok, false)
  assert.deepEqual(createStore(storage).initial.entries, initial)
  fail = false
  assert(store.save('entries', draft).ok)
  const cleared = { ...draft, reflections: { ...draft.reflections, '2026-12-21': { ...fields, worked: '' } } }
  assert(store.save('entries', cleared).ok)
  assert.deepEqual(createStore(storage).initial.entries, cleared)
  const other = createStore(storage)
  assert(other.save('entries', { ...cleared, reflections: {} }).ok)
  assert.equal(store.save('entries', draft).ok, false)
  assert.deepEqual(createStore(storage).initial.entries.reflections, {})
})
