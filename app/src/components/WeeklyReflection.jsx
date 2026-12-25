import { useState } from 'react'
import { Button } from './ui/button'
import { Label } from './ui/label'
import { formatDate } from '../lib/dates.js'
import { emptyReflection, reflectionFields } from '../lib/history.js'

// Сохраняет рефлексию по неделям и удерживает все несохранённые тексты для копирования и повтора.
export default function WeeklyReflection({ state, first, onSave, disabled, onError }) {
  const [drafts, setDrafts] = useState({})
  const [message, setMessage] = useState('')
  const fields = drafts[first] ?? state.reflections?.[first] ?? emptyReflection()
  const pendingDrafts = Object.entries(drafts).filter(([week, draft]) => reflectionFields.some(([field]) => draft[field] !== (state.reflections?.[week] ?? emptyReflection())[field]))

  // Сохраняет все поля за исходную неделю, не удаляя черновик при отказе.
  function save(week, next) {
    setDrafts(previous => ({ ...previous, [week]: next }))
    const result = onSave(week, next)
    if (result.ok) {
      setDrafts(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== week)))
      setMessage('Рефлексия сохранена.')
    } else { setMessage(result.error); onError() }
  }

  return <section className="grid min-w-0 gap-4" aria-labelledby="reflection-title">
    <h3 id="reflection-title" className="text-lg font-semibold">Рефлексия · неделя с {formatDate(first)}</h3>
    {reflectionFields.map(([field, label]) => <div key={field} className="grid min-w-0 gap-2">
      <Label htmlFor={`reflection-${field}`}>{label}</Label>
      <textarea id={`reflection-${field}`} className="min-h-24 w-full min-w-0 rounded-lg border border-outline bg-card p-4 text-base focus-visible:outline-2 focus-visible:outline-ring" value={fields[field]} readOnly={disabled} onChange={event => save(first, { ...fields, [field]: event.target.value })} />
    </div>)}
    <p role="status" className="text-sm text-muted-foreground">{pendingDrafts.length === 0 && Object.keys(drafts).length > 0 ? 'Рефлексия сохранена.' : message || 'Сохраняется автоматически, включая очистку.'}</p>
    {pendingDrafts.length > 0 && <p role="alert" className="text-sm text-destructive">Есть несохранённый текст. Скопируйте его или повторите сохранение. До сохранения не закрывайте страницу.</p>}
    {pendingDrafts.map(([week, draft]) => <div key={week} className="grid min-w-0 gap-4 rounded-xl border border-outline p-4">
      <Label htmlFor={`reflection-draft-${week}`}>Несохранённая рефлексия · неделя с {formatDate(week)}</Label>
      <textarea id={`reflection-draft-${week}`} className="min-h-32 w-full min-w-0 rounded-lg border border-outline bg-card p-4 text-base" readOnly value={reflectionFields.map(([field, label]) => `${label}: ${draft[field]}`).join('\n\n')} />
      <Button variant="outline" className="min-h-12 whitespace-normal" disabled={disabled} onClick={() => save(week, draft)}>Повторить сохранение за {formatDate(week)}</Button>
    </div>)}
  </section>
}
