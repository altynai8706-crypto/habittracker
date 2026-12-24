import { validDate } from './dates.js'

export const weekdays = [[1, 'Пн'], [2, 'Вт'], [3, 'Ср'], [4, 'Чт'], [5, 'Пт'], [6, 'Сб'], [0, 'Вс']]

// Разбирает только десятичную запись с точкой или запятой.
export function parseDecimal(value) {
  const text = value.trim().replace(',', '.')
  const number = Number(text)
  return /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && !Number.isNaN(number) && Number.isFinite(number) ? number : NaN
}

// Проверяет обязательное положительное количество с понятной ошибкой.
function quantityError(value, field) {
  const target = field === 'target'
  const number = parseDecimal(value)
  if (!value.trim()) return target ? 'Введите дневную цель.' : 'Введите шаг.'
  else if (Number.isNaN(number)) return target ? 'Введите цель числом с точкой или запятой.' : 'Введите шаг числом с точкой или запятой.'
  else if (number <= 0 || number > 1000000) return target ? 'Цель должна быть больше 0 и не больше 1 000 000.' : 'Шаг должен быть больше 0 и не больше 1 000 000.'
  return ''
}

// Создаёт независимый черновик без обрезания прежних значений.
export function entryDraft(entry) {
  return { type: entry?.type ?? 'habit', name: entry?.name ?? '', description: entry?.description ?? '', category: entry?.category ?? 'Другое', tracking: entry?.quantityGoal ? 'quantity' : 'checkbox', target: String(entry?.quantityGoal?.target ?? ''), unit: entry?.quantityGoal?.unit ?? '', step: String(entry?.quantityGoal?.step ?? 1), frequency: entry?.frequency ?? 'daily', days: [...(entry?.days ?? [])], date: entry?.date ?? '' }
}

// Проверяет все применимые поля в порядке перехода фокуса.
export function validateDraft(draft, previous) {
  const errors = {}
  const name = draft.name.trim()
  if (!name) errors.name = 'Введите название привычки или задачи.'
  else if ([...name].length > 100) errors.name = 'Название должно быть не длиннее 100 символов.'
  const quantity = draft.type === 'habit' && draft.tracking === 'quantity'
  if (quantity) {
    if (quantityError(draft.target, 'target')) errors.target = quantityError(draft.target, 'target')
    if (!draft.unit.trim()) errors.unit = 'Введите единицу измерения.'
    else if ([...draft.unit.trim()].length > 30) errors.unit = 'Единица измерения должна быть не длиннее 30 символов'
    if (quantityError(draft.step, 'step')) errors.step = quantityError(draft.step, 'step')
  }
  if (draft.frequency === 'weekly' && !draft.days.length) errors.days = 'Выберите хотя бы один день недели.'
  if (draft.frequency === 'once' && (draft.type !== 'task' || !validDate(draft.date))) errors.date = 'Выберите корректную дату разовой задачи.'
  if (previous && Boolean(previous.quantityGoal) !== quantity) errors.tracking = 'Для другого способа учёта создайте отдельную привычку.'
  return errors
}

// Формирует совместимую запись, сохраняя неизвестные поля прежней записи.
export function buildEntry(draft, previous) {
  return { ...previous, id: previous?.id ?? crypto.randomUUID(), type: draft.type, name: draft.name.trim(), description: draft.description.trim(), category: draft.category, frequency: draft.frequency, days: draft.frequency === 'weekly' ? [...draft.days] : [], date: draft.frequency === 'once' ? draft.date : '', ...(draft.type === 'habit' && draft.tracking === 'quantity' ? { quantityGoal: { ...previous?.quantityGoal, target: parseDecimal(draft.target), unit: draft.unit.trim(), step: parseDecimal(draft.step) } } : {}) }
}

// Подписывает расписание без выдумывания прошлых дат.
export function scheduleText(entry) {
  if (entry.frequency === 'once') return `Разово: ${entry.date}`
  if (entry.frequency === 'weekly') return weekdays.filter(([day]) => entry.days.includes(day)).map(([, label]) => label).join(', ')
  return 'Каждый день'
}
