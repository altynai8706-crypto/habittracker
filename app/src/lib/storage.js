import { record, validAppearance, validState } from './validation.js'

export const keys = { entries: 'my-day.entries.v1', appearance: 'my-day.appearance.v2', previous: 'my-day.backup.previous.v1', pending: 'my-day.backup.pending.v1' }
export const conflictMessage = 'Данные изменены в другой вкладке. Изменения здесь не сохранены. Скопируйте введённый текст и обновите страницу (F5).'

// Создаёт новые настройки, не разделяя изменяемые объекты между запусками.
function defaultAppearance() {
  return { version: 2, name: '', moods: {}, started: {}, theme: 'system', photo: '', categoryStyles: {} }
}

// Записывает исходную строку или удаляет отсутствовавший ключ.
function put(storage, key, raw) {
  if (raw === null) storage.removeItem(key)
  else storage.setItem(key, raw)
}

// Завершает откат незавершённой замены до чтения основных данных.
function recover(storage) {
  const raw = storage.getItem(keys.pending)
  if (raw === null) return
  const journal = JSON.parse(raw)
  if (!record(journal) || journal.version !== 1 || !record(journal.before) ||
    !['entries', 'appearance'].every(key => Object.hasOwn(journal.before, key) && (journal.before[key] === null || typeof journal.before[key] === 'string')) ||
    !(journal.previousBefore === null || typeof journal.previousBefore === 'string')) throw Error('Invalid recovery journal')
  storage.removeItem(keys.entries)
  storage.removeItem(keys.appearance)
  storage.removeItem(keys.previous)
  put(storage, keys.entries, journal.before.entries)
  put(storage, keys.appearance, journal.before.appearance)
  put(storage, keys.previous, journal.previousBefore)
  storage.removeItem(keys.pending)
}

// Загружает данные и предоставляет проверяемую границу записи для обеих групп данных.
export function createStore(storage) {
  const snapshots = new Map()
  const initial = { entries: { categories: [], entries: [] }, appearance: defaultAppearance() }
  const blocked = { entries: false, appearance: false }
  const errors = []
  let conflict = false
  try { recover(storage) }
  catch {
    blocked.entries = blocked.appearance = true
    errors.push('Не удалось восстановить незавершённую операцию. Запись отключена. Журнал сохранён; проверьте доступ к хранилищу и нажмите F5.')
    return { initial, blocked, error: errors.join(' '), check: () => errors.join(' '), save: () => ({ ok: false, error: errors.join(' ') }) }
  }
  for (const group of ['entries', 'appearance']) {
    try {
      const raw = storage.getItem(keys[group])
      snapshots.set(keys[group], raw)
      if (raw !== null) {
        const parsed = JSON.parse(raw)
        if (!(group === 'entries' ? validState(parsed) : validAppearance(parsed))) throw Error('Invalid data')
        initial[group] = group === 'appearance' ? { ...defaultAppearance(), ...parsed } : parsed
      }
    } catch {
      blocked[group] = true
      errors.push(group === 'entries' ? 'Не удалось прочитать записи. Их сохранение отключено, исходные данные не перезаписаны.' : 'Не удалось прочитать оформление. Его сохранение отключено, исходные настройки не перезаписаны.')
    }
  }

  // Сверяет исходные строки также непосредственно перед записью.
  function check() {
    try {
      if (storage.getItem(keys.pending) !== null || [...snapshots].some(([key, raw]) => storage.getItem(key) !== raw)) conflict = true
      return conflict ? conflictMessage : ''
    } catch { return 'Не удалось проверить хранилище. Запись отключена до восстановления доступа. Нажмите F5.' }
  }

  // Сохраняет только проверенную группу и обновляет её контрольную строку после успеха.
  function save(group, next) {
    if (!['entries', 'appearance'].includes(group) || blocked[group]) return { ok: false, error: errors.join(' ') || 'Сохранение отключено. Нажмите F5.' }
    const error = check()
    if (error) return { ok: false, error }
    try {
      if (!(group === 'entries' ? validState(next) : validAppearance(next))) throw Error('Invalid data')
      const raw = JSON.stringify(next)
      storage.setItem(keys[group], raw)
      snapshots.set(keys[group], raw)
      return { ok: true }
    } catch { return { ok: false, error: 'Не удалось сохранить изменения. Ввод оставлен на странице. Проверьте свободное место и доступ к хранилищу и повторите сохранение.' } }
  }

  return { initial, blocked, error: errors.join(' '), check, save }
}

// Получает localStorage с обработкой запрета доступа браузером.
export function createBrowserStore() {
  try { return createStore(window.localStorage) }
  catch { return createStore({ getItem() { throw Error('Storage unavailable') } }) }
}
