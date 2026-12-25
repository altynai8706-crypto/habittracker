import { dateObject, shiftDate, validDate } from './dates.js'
import { formatQuantity } from './day.js'

export const reflectionFields = [['win', 'Главная победа'], ['worked', 'Что получилось'], ['improve', 'Что улучшить']]

// Возвращает пустую рефлексию без общего изменяемого объекта.
export function emptyReflection() {
  return { win: '', worked: '', improve: '' }
}

// Рассчитывает прогресс только по реальному снимку, различая отсутствие плана и данных.
export function progressFor(state, date, today) {
  if (date > today) return { status: 'future', done: 0, total: 0, percent: 0, label: 'Ещё впереди' }
  const day = state.days?.[date]
  if (!day) return { status: 'unknown', done: 0, total: 0, percent: 0, label: 'Нет данных' }
  const total = day.entries.length
  const done = day.entries.filter(entry => day.completed.includes(entry.id)).length
  const percent = total ? Math.round(100 * done / total) : 0
  return { status: total ? 'planned' : 'empty', done, total, percent, label: total ? `${percent}% · выполнено ${done} из ${total}` : 'Нет плана' }
}

// Собирает семь дней и взвешенный итог недели без будущих и неизвестных планов.
export function weekMetrics(state, first, today) {
  const dates = Array.from({ length: 7 }, (_, index) => shiftDate(first, index))
  const days = dates.map(date => ({ date, ...progressFor(state, date, today) }))
  const total = days.reduce((sum, day) => sum + day.total, 0)
  const done = days.reduce((sum, day) => sum + day.done, 0)
  return { days, total, done, percent: total ? Math.round(100 * done / total) : 0, unknown: days.some(day => day.status === 'unknown') }
}

// Перечисляет даты выбранного месяца по местному календарю.
export function monthDates(first) {
  const next = dateObject(first)
  next.setMonth(next.getMonth() + 1)
  next.setDate(0)
  return Array.from({ length: next.getDate() }, (_, index) => shiftDate(first, index))
}

// Считает серию привычек, оставляя незавершённый сегодняшний день открытым.
export function habitStreak(state, today) {
  let date = today
  let count = 0
  const current = state.days?.[today]
  const todaysHabits = current?.entries.filter(entry => entry.type === 'habit') ?? []
  if (current && (!todaysHabits.length || !todaysHabits.every(entry => current.completed.includes(entry.id)))) date = shiftDate(today, -1)
  while (validDate(date)) {
    const day = state.days?.[date]
    if (!day) return { count, unknown: true }
    const habits = day.entries.filter(entry => entry.type === 'habit')
    if (habits.some(entry => !day.completed.includes(entry.id))) return { count, unknown: false }
    if (habits.length) count += 1
    if (date === '0001-01-01') break
    date = shiftDate(date, -1)
  }
  return { count, unknown: false }
}

// Находит привычки из текущего списка и снимков за последние 21 день, включая удалённые.
export function trackerHabits(state, dates) {
  const habits = new Map()
  for (const date of dates) {
    for (const entry of state.days?.[date]?.entries ?? []) if (entry.type === 'habit') habits.set(entry.id, entry)
  }
  for (const entry of state.entries) if (entry.type === 'habit') habits.set(entry.id, entry)
  return [...habits.values()]
}

// Описывает отметку и количественную цель из исходного снимка дня.
export function habitCell(state, date, id) {
  const day = state.days?.[date]
  if (!day) return { symbol: '?', label: 'Нет данных', done: false }
  const entry = day.entries.find(entry => entry.id === id && entry.type === 'habit')
  if (!entry) return { symbol: '—', label: 'Не запланировано', done: false }
  const done = day.completed.includes(id)
  const goal = entry.quantityGoal
  const quantity = goal ? ` · ${formatQuantity(day.quantities?.[id] ?? 0)} из ${formatQuantity(goal.target)} ${goal.unit}` : ''
  return { symbol: done ? '✓' : '○', label: `${entry.name}: ${done ? 'Выполнено' : 'Не отмечено'}${quantity}`, quantity: quantity.slice(3), done }
}
