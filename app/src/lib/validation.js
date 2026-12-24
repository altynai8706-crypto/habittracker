import { validDate, weekStart } from './dates.js'

export const builtInCategories = ['Здоровье', 'Спорт', 'Питание', 'Работа и бизнес', 'Обучение', 'Саморазвитие', 'Семья', 'Дом', 'Финансы', 'Духовное развитие', 'Отдых', 'Другое']

// Проверяет обычный объект, исключая массив и null.
export function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

// Проверяет сохранённую фотографию совместимого формата.
export function validPhoto(value) {
  return value === '' || (typeof value === 'string' && value.length <= 200 * 1024 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))
}

// Проверяет настройки, допуская отсутствие необязательных полей старых данных.
export function validAppearance(value) {
  return record(value) && value.version === 2 &&
    (value.name === undefined || typeof value.name === 'string') &&
    (value.theme === undefined || ['system', 'light', 'dark'].includes(value.theme)) &&
    (value.photo === undefined || validPhoto(value.photo)) &&
    (value.moods === undefined || (record(value.moods) && Object.entries(value.moods).every(([date, mood]) => validDate(date) && Number.isInteger(mood) && mood >= 0 && mood <= 4))) &&
    (value.started === undefined || (record(value.started) && Object.entries(value.started).every(([date, ids]) => validDate(date) && Array.isArray(ids) && new Set(ids).size === ids.length && ids.every(id => typeof id === 'string' && id)))) &&
    (value.categoryStyles === undefined || (record(value.categoryStyles) && Object.values(value.categoryStyles).every(style => record(style) && typeof style.color === 'string' && typeof style.icon === 'string')))
}

// Проверяет допустимое количество или положительную цель.
function validQuantity(value, positive = false) {
  return typeof value === 'number' && Number.isFinite(value) && value <= 1000000 && (positive ? value > 0 : value >= 0)
}

// Проверяет запись без ограничения длины прежних названий.
function validEntry(entry, categories) {
  if (!record(entry)) return false
  const goal = entry.quantityGoal
  return typeof entry.id === 'string' && Boolean(entry.id) && ['habit', 'task'].includes(entry.type) &&
    typeof entry.name === 'string' && Boolean(entry.name.trim()) && typeof entry.description === 'string' && categories.includes(entry.category) &&
    (!Object.hasOwn(entry, 'quantityGoal') || (entry.type === 'habit' && record(goal) && validQuantity(goal.target, true) && typeof goal.unit === 'string' && Boolean(goal.unit.trim()) && (goal.step === undefined || validQuantity(goal.step, true)))) &&
    ['daily', 'weekly', 'once'].includes(entry.frequency) && Array.isArray(entry.days) && entry.days.every(day => Number.isInteger(day) && day >= 0 && day <= 6) &&
    (entry.frequency !== 'weekly' || entry.days.length > 0) && (entry.frequency !== 'once' || (entry.type === 'task' && validDate(entry.date)))
}

// Проверяет список записей и уникальность их идентификаторов.
function validEntries(entries, categories) {
  return Array.isArray(entries) && entries.every(entry => validEntry(entry, categories)) && new Set(entries.map(entry => entry.id)).size === entries.length
}

// Проверяет снимок дня, ссылки и согласованность количественного выполнения.
function validDay(day, categories) {
  if (!record(day) || typeof day.notes !== 'string' || !validEntries(day.entries, categories)) return false
  if (!Array.isArray(day.completed) || !Array.isArray(day.priorities) || day.priorities.length > 3) return false
  if (![day.completed, day.priorities].every(ids => new Set(ids).size === ids.length && ids.every(id => day.entries.some(entry => entry.id === id)))) return false
  if (!day.priorities.every(id => day.entries.some(entry => entry.id === id && entry.type === 'task'))) return false
  if (day.quantities !== undefined && (!record(day.quantities) || !Object.entries(day.quantities).every(([id, amount]) => validQuantity(amount) && day.entries.some(entry => entry.id === id && entry.quantityGoal)))) return false
  return day.entries.every(entry => !entry.quantityGoal || day.completed.includes(entry.id) === ((day.quantities?.[entry.id] ?? 0) >= entry.quantityGoal.target))
}

// Проверяет совместимое хранилище записей, снимков и рефлексии без изменения данных.
export function validState(value) {
  if (!record(value) || !Array.isArray(value.categories) || !value.categories.every(category => typeof category === 'string' && category.trim())) return false
  const categories = [...builtInCategories, ...value.categories]
  return new Set(categories.map(category => category.trim().toLocaleLowerCase('ru'))).size === categories.length && validEntries(value.entries, categories) &&
    (value.days === undefined || (record(value.days) && Object.entries(value.days).every(([date, day]) => validDate(date) && validDay(day, categories)))) &&
    (value.reflections === undefined || (record(value.reflections) && Object.entries(value.reflections).every(([date, fields]) => validDate(date) && weekStart(date) === date && record(fields) && ['win', 'worked', 'improve'].every(field => typeof fields[field] === 'string'))))
}
