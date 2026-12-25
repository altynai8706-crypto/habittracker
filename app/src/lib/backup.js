import { record, validAppearance, validState } from './validation.js'

export const backupLimit = 10 * 1024 * 1024

// Проверяет обе группы копии без нормализации и потери неизвестных полей.
export function validBackupData(value) {
  return record(value) && Object.hasOwn(value, 'entries') && Object.hasOwn(value, 'appearance') &&
    (value.entries === null || validState(value.entries)) && (value.appearance === null || validAppearance(value.appearance))
}

// Читает совместимый JSON старой страницы и проверяет размер в байтах UTF-8.
export function parseBackup(text) {
  if (typeof text !== 'string' || text.length > backupLimit || new TextEncoder().encode(text).length > backupLimit) throw Error('Выберите JSON размером не более 10 МиБ (UTF-8).')
  let file
  try { file = JSON.parse(text.replace(/^\uFEFF/, '')) }
  catch { throw Error('Не удалось прочитать JSON. Выберите корректную резервную копию My Day.') }
  if (!record(file) || file.format !== 'my-day-backup' || file.version !== 1 || typeof file.exportedAt !== 'string' ||
    !Number.isFinite(Date.parse(file.exportedAt)) || new Date(file.exportedAt).toISOString() !== file.exportedAt) throw Error('Формат или версия резервной копии не поддерживается.')
  if (!validBackupData(file.data)) throw Error('В копии некорректные записи, даты, история или настройки. Данные не изменены.')
  return file.data
}

// Формирует файл прежнего формата только из двух основных групп данных.
export function stringifyBackup(data) {
  const text = JSON.stringify({ format: 'my-day-backup', version: 1, exportedAt: new Date().toISOString(), data }, null, 2)
  parseBackup(text)
  return text
}
