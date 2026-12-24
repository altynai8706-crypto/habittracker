import assert from 'node:assert/strict'
import test from 'node:test'
import { buildEntry, entryDraft, parseDecimal, validateDraft } from './entry-form.js'
import { validState } from './validation.js'
import { createStore } from './storage.js'

// Подготавливает корректную количественную привычку для граничных сценариев.
function quantityDraft() {
  return { ...entryDraft(), name: ' Вода ', tracking: 'quantity', target: '5,5', unit: ' литра ', step: '0,25' }
}

test('Десятичные формы принимаются, другие форматы и бесконечности отклоняются', () => {
  for (const text of ['5,5', '5.5', '.5', ',5', '5.', '5,', ' 0,25 ', '1000000']) assert(Number.isFinite(parseDecimal(text)), text)
  for (const text of ['', ' ', 'abc', 'NaN', 'Infinity', '1e3', '0x10', '+1', '1 2', '1,2.3', '9'.repeat(400)]) assert(Number.isNaN(parseDecimal(text)), text)
  for (const text of ['0', '-1', '1000001']) {
    const errors = validateDraft({ ...quantityDraft(), target: text, step: text })
    assert.match(errors.target, /больше 0/)
    assert.match(errors.step, /больше 0/)
  }
})

test('Все ошибки возвращаются вместе, Unicode и границы проверяются после trim', () => {
  assert.deepEqual(Object.keys(validateDraft({ ...quantityDraft(), name: ' ', target: '', unit: '', step: '' })), ['name', 'target', 'unit', 'step'])
  assert.deepEqual(validateDraft({ ...quantityDraft(), name: ` ${'🌿'.repeat(100)} `, unit: ` ${'🌿'.repeat(30)} `, step: '1000000' }), {})
  const errors = validateDraft({ ...quantityDraft(), name: '🌿'.repeat(101), unit: '🌿'.repeat(31) })
  assert.match(errors.name, /100/)
  assert.equal(errors.unit, 'Единица измерения должна быть не длиннее 30 символов')
  assert.deepEqual(validateDraft({ ...entryDraft(), name: 'Задача', type: 'task', tracking: 'quantity' }), {})
})

test('Расписания и запрет смены учёта проверяются при сохранении', () => {
  const draft = { ...entryDraft(), name: 'Читать', frequency: 'weekly' }
  assert.match(validateDraft(draft).days, /хотя бы один/)
  assert.deepEqual(validateDraft({ ...draft, days: [1, 3] }), {})
  assert.match(validateDraft({ ...draft, type: 'task', frequency: 'once', date: '2026-02-30' }).date, /корректную дату/)
  assert.deepEqual(validateDraft({ ...draft, type: 'task', frequency: 'once', date: '2026-12-25' }), {})
  assert.match(validateDraft(quantityDraft(), { id: 'old' }).tracking, /отдельную привычку/)
})

test('Создание, правка и удаление переживают перезагрузку без изменения снимков и неизвестных полей', () => {
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
  const entry = buildEntry(quantityDraft())
  assert.equal(entry.name, 'Вода')
  assert.deepEqual(entry.quantityGoal, { target: 5.5, unit: 'литра', step: .25 })
  const day = { entries: [entry], completed: [], priorities: [], notes: '', quantities: { [entry.id]: 2 } }
  const initial = { categories: [], entries: [entry], days: { '2026-12-24': day }, extra: 'keep' }
  assert(validState(initial))
  const store = createStore(storage)
  assert(store.save('entries', initial).ok)
  const edited = buildEntry({ ...entryDraft(entry), target: '1', unit: 'мл', step: '2' }, { ...entry, extra: 'keep' })
  const next = { ...initial, entries: [edited] }
  assert(store.save('entries', next).ok)
  assert.equal(edited.extra, 'keep')
  assert.deepEqual(createStore(storage).initial.entries.days, initial.days)
  assert(store.save('entries', { ...next, entries: [] }).ok)
  assert.deepEqual(createStore(storage).initial.entries, { ...initial, entries: [] })
})
