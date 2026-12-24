import { useRef, useState } from 'react'
import { Button } from './ui/button'
import EntryField from './EntryField.jsx'
import CategoryEditor from './CategoryEditor.jsx'
import { buildEntry, entryDraft, validateDraft, weekdays } from '../lib/entry-form.js'
// Проверяет все поля и сохраняет только готовую запись, оставляя ввод при ошибке.
export default function EntryForm({ entry, categories, appearance, onSave, onAddCategory, onSaveAppearance, disabled, appearanceDisabled, onClose }) {
  const [draft, setDraft] = useState(() => entryDraft(entry))
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const form = useRef(null)
  const quantitative = draft.type === 'habit' && draft.tracking === 'quantity'

  // Обновляет поле и перепроверяет только уже показанные ошибки.
  function change(name, value) {
    const next = { ...draft, [name]: value }
    if (name === 'type' && value === 'habit' && next.frequency === 'once') next.frequency = 'daily'
    setDraft(next)
    const checked = validateDraft(next, entry)
    setErrors(previous => Object.fromEntries(Object.keys(previous).filter(key => checked[key]).map(key => [key, checked[key]])))
  }

  // Отклоняет неверную отправку и фокусирует первое ошибочное поле.
  function submit(event) {
    event.preventDefault()
    const nextErrors = validateDraft(draft, entry)
    setErrors(nextErrors)
    setSaveError('')
    if (Object.keys(nextErrors).length) {
      const first = Object.keys(nextErrors)[0]
      form.current.querySelector(`#entry-${first === 'days' ? 'day-1' : first}`)?.focus()
    } else {
      const result = onSave(buildEntry(draft, entry))
      if (result.ok) onClose()
      else setSaveError(result.error)
    }
  }

  // Передаёт управляемое значение и общие атрибуты выбранному полю.
  function field(name) {
    return { name, value: draft[name], error: errors[name], onChange: event => change(name, event.target.value) }
  }

  return <form ref={form} noValidate onSubmit={submit} className="grid min-w-0 gap-4">
    <EntryField {...field('type')} label="Тип" as="select" disabled={Boolean(entry?.quantityGoal)}><option value="habit">Привычка</option><option value="task">Задача</option></EntryField>
    <EntryField {...field('name')} label="Название" required autoComplete="off" />
    {draft.type === 'habit' && <EntryField {...field('tracking')} label="Учёт" as="select" disabled={Boolean(entry)} hint={entry ? 'Для другого способа учёта создайте отдельную привычку.' : ''}><option value="checkbox">Галочка</option><option value="quantity">Количество</option></EntryField>}
    {quantitative && <>
      <EntryField {...field('target')} label="Дневная цель" required inputMode="decimal" />
      <EntryField {...field('unit')} label="Единица измерения" required />
      <EntryField {...field('step')} label="Шаг" required inputMode="decimal" hint="На сколько меняется результат кнопками + и −. Шаг может превышать цель." />
    </>}
    <EntryField {...field('description')} label="Описание (необязательно)" as="textarea" rows={3} />
    <CategoryEditor category={draft.category} categories={categories} appearance={appearance} onSelect={value => change('category', value)} onAdd={onAddCategory} onSaveAppearance={onSaveAppearance} disabled={disabled} appearanceDisabled={appearanceDisabled} />
    <EntryField {...field('frequency')} label="Расписание" as="select"><option value="daily">Каждый день</option><option value="weekly">По дням недели</option>{draft.type === 'task' && <option value="once">Разовая дата</option>}</EntryField>
    {draft.frequency === 'weekly' && <fieldset aria-describedby="entry-days-error" className="grid gap-2"><legend>Дни недели</legend><div className="flex flex-wrap gap-2">{weekdays.map(([day, label]) => <label key={day} className="flex min-h-12 min-w-12 cursor-pointer items-center gap-2 rounded-lg border border-outline p-2"><input id={`entry-day-${day}`} type="checkbox" checked={draft.days.includes(day)} aria-invalid={Boolean(errors.days)} onChange={event => change('days', event.target.checked ? [...draft.days, day] : draft.days.filter(value => value !== day))} className="size-5 accent-primary" />{label}</label>)}</div><p id="entry-days-error" aria-live="polite" className="text-sm text-destructive">{errors.days}</p></fieldset>}
    {draft.frequency === 'once' && <EntryField {...field('date')} label="Дата" type="date" required />}
    <p role="alert" className="break-words text-sm text-destructive">{saveError}</p>
    <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" className="min-h-12" onClick={onClose}>Отмена</Button><Button type="submit" className="min-h-12" disabled={disabled}>Сохранить</Button></div>
  </form>
}
