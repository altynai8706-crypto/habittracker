// Возвращает дату по местному времени устройства.
export function localDate(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

// Преобразует календарную дату в местный полдень без сдвига часового пояса.
export function dateObject(key) {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(0)
  date.setFullYear(year, month - 1, day)
  date.setHours(12, 0, 0, 0)
  return date
}

// Проверяет реальную календарную дату поддерживаемого формата.
export function validDate(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && key >= '0001-01-01' && localDate(dateObject(key)) === key
}

// Сдвигает дату на указанное число местных дней.
export function shiftDate(key, offset) {
  const date = dateObject(key)
  date.setDate(date.getDate() + offset)
  return localDate(date)
}

// Находит понедельник выбранной недели.
export function weekStart(key) {
  return shiftDate(key, -((dateObject(key).getDay() + 6) % 7))
}

// Форматирует местную дату для подписи на русском языке.
export function formatDate(key) {
  return dateObject(key).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })
}
