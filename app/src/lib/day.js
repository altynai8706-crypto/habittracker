import { dateObject } from './dates.js'

// Отбирает план по расписанию указанной местной даты.
export function scheduledEntries(entries, date) {
  return entries.filter(entry => entry.frequency === 'daily' || (entry.frequency === 'weekly' && entry.days.includes(dateObject(date).getDay())) || (entry.frequency === 'once' && entry.date === date))
}

// Возвращает сохранённый день без создания выдуманного прошлого плана.
export function dayState(state, date) {
  return state.days?.[date] ?? { entries: [], completed: [], priorities: [], notes: '' }
}

// Обновляет только снимок текущей даты, сохраняя независимые прошлые снимки.
export function withToday(state, date) {
  const previous = dayState(state, date)
  const entries = scheduledEntries(state.entries, date).map(entry => ({ ...entry, days: [...entry.days], ...(entry.quantityGoal ? { quantityGoal: { ...entry.quantityGoal } } : {}) }))
  const day = { ...previous, entries,
    completed: entries.filter(entry => entry.quantityGoal ? (previous.quantities?.[entry.id] ?? 0) >= entry.quantityGoal.target : previous.completed.includes(entry.id)).map(entry => entry.id),
    priorities: previous.priorities.filter(id => entries.some(entry => entry.id === id && entry.type === 'task')),
    ...(previous.quantities ? { quantities: Object.fromEntries(Object.entries(previous.quantities).filter(([id]) => entries.some(entry => entry.id === id && entry.quantityGoal))) } : {}),
  }
  return { ...state, days: { ...state.days, [date]: day } }
}

// Вычисляет показатели только по сохранённым результатам указанного плана.
export function dayMetrics(day, started = []) {
  const habits = day.entries.filter(entry => entry.type === 'habit')
  const done = habits.filter(entry => day.completed.includes(entry.id)).length
  const active = habits.filter(entry => !day.completed.includes(entry.id) && (entry.quantityGoal ? (day.quantities?.[entry.id] ?? 0) > 0 : started.includes(entry.id))).length
  return { total: habits.length, done, active, waiting: habits.length - done - active, habitPercent: habits.length ? Math.round(100 * done / habits.length) : 0, percent: day.entries.length ? Math.round(100 * day.completed.length / day.entries.length) : 0 }
}

// Складывает десятичные числа через целые разряды без накопления погрешности.
export function quantityDelta(value, step, direction) {
  const current = decimalParts(value)
  const delta = decimalParts(step)
  const scale = Math.max(current.scale, delta.scale)
  const sum = current.integer * 10n ** BigInt(scale - current.scale) + BigInt(direction) * delta.integer * 10n ** BigInt(scale - delta.scale)
  if (sum <= 0n) return 0
  const digits = sum.toString().padStart(scale + 1, '0')
  return Math.min(1000000, Number(scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}` : digits))
}

// Разбирает конечное положительное число, включая научную запись из старого хранилища.
function decimalParts(number) {
  const [mantissa, exponent = '0'] = String(number).split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  const scale = fraction.length - Number(exponent)
  return { integer: BigInt(whole + fraction) * 10n ** BigInt(Math.max(0, -scale)), scale: Math.max(0, scale) }
}

// Показывает число без экспоненты и без потери малых десятичных значений.
export function formatQuantity(value) {
  return value.toLocaleString('ru-RU', { useGrouping: false, maximumFractionDigits: 100 })
}
