import { useState } from 'react'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Input } from './ui/input'
import { Label } from './ui/label'
import TodayEntry from './TodayEntry.jsx'
import { dayMetrics } from '../lib/day.js'
import { localDate } from '../lib/dates.js'

// Связывает сегодняшний план с черновиками количеств, не включая поиск в расчёты.
export default function TodayPanel({ day, appearance, onDay, onSaveAppearance, disabled, appearanceDisabled }) {
  const [query, setQuery] = useState('')
  const [drafts, setDrafts] = useState({})
  const [message, setMessage] = useState('')
  const metrics = dayMetrics(day)
  const needle = query.trim().toLocaleLowerCase('ru')
  const ordered = [...day.entries.filter(entry => day.priorities.includes(entry.id)), ...day.entries.filter(entry => !day.priorities.includes(entry.id))]
  const filtered = ordered.filter(entry => [entry.name, entry.description, entry.category].some(text => text.toLocaleLowerCase('ru').includes(needle)))

  // Меняет отметку или приоритет только в исходном дне открытого плана.
  function toggle(entry, field) {
    const selected = day[field].includes(entry.id)
    if (field === 'priorities' && !selected && day.priorities.length >= 3) { setMessage('Можно выбрать до трёх приоритетных задач.'); return }
    const result = onDay(day.date, { ...day, [field]: selected ? day[field].filter(id => id !== entry.id) : [...day[field], entry.id] })
    setMessage(result.ok ? '' : result.error)
    if (result.ok && field === 'completed' && (appearance.started?.[day.date] ?? []).includes(entry.id)) {
      const cleanup = onSaveAppearance({ ...appearance, started: { ...appearance.started, [day.date]: appearance.started[day.date].filter(id => id !== entry.id) } })
      if (!cleanup.ok) setMessage(cleanup.error)
    }
  }

  // Сохраняет начало привычки отдельно от выполнения и проверяет местные сутки.
  function start(entry) {
    if (day.date !== localDate()) { setMessage('Начался новый день. Повторите действие в новом плане.'); return }
    const ids = appearance.started?.[day.date] ?? []
    const result = onSaveAppearance({ ...appearance, started: { ...appearance.started, [day.date]: ids.includes(entry.id) ? ids.filter(id => id !== entry.id) : [...ids, entry.id] } })
    setMessage(result.ok ? '' : result.error)
  }

  // Запоминает текст вместе с исходной датой и единицей измерения.
  function keepDraft(entry, value) {
    setDrafts(previous => ({ ...previous, [`${day.date}:${entry.id}`]: { date: day.date, name: entry.name, unit: entry.quantityGoal.unit, value } }))
  }

  // Удаляет только успешно сохранённый черновик нужной записи и даты.
  function saveQuantity(entry, amount) {
    const result = onDay(day.date, { ...day, quantities: { ...day.quantities, [entry.id]: amount } })
    if (result.ok) setDrafts(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== `${day.date}:${entry.id}`)))
    return result
  }

  return <Card id="today" className="min-w-0 rounded-2xl md:col-span-2">
    <CardHeader><CardTitle className="text-xl">Мой день</CardTitle></CardHeader>
    <CardContent className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <svg viewBox="0 0 80 80" className="size-24 shrink-0 -rotate-90" role="img" aria-label={`Общий план: ${metrics.percent}%`}><circle cx="40" cy="40" r="32" fill="none" stroke="currentColor" strokeWidth="8" className="text-secondary" /><circle cx="40" cy="40" r="32" fill="none" pathLength="100" stroke="currentColor" strokeWidth="8" strokeDasharray={`${metrics.percent} 100`} className="text-primary transition-all motion-reduce:transition-none" /></svg>
        <p role="status">Выполнено {day.completed.length} из {day.entries.length} · {metrics.percent}%</p>
      </div>
      <div className="grid gap-2"><Label htmlFor="today-search">Поиск в плане</Label><Input id="today-search" className="min-h-12" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Название, описание, категория" /></div>
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      {['habit', 'task'].map(type => <section key={type} className="grid min-w-0 gap-4" aria-label={type === 'habit' ? 'Привычки сегодня' : 'Задачи сегодня'}>
        <h3 className="font-semibold">{type === 'habit' ? 'Привычки' : 'Задачи'}</h3>
        {!filtered.some(entry => entry.type === type) && <p className="text-sm text-muted-foreground">{needle ? 'Ничего не найдено.' : type === 'habit' ? 'На сегодня привычек нет. Добавьте привычку в разделе «Записи».' : 'На сегодня задач нет.'}</p>}
        <ul className="grid min-w-0 gap-4">{filtered.filter(entry => entry.type === type).map(entry => <TodayEntry key={`${day.date}:${entry.id}`} entry={entry} day={day} appearance={appearance} disabled={disabled} appearanceDisabled={appearanceDisabled} onToggle={() => toggle(entry, 'completed')} onPriority={() => toggle(entry, 'priorities')} onStart={() => start(entry)} draft={drafts[`${day.date}:${entry.id}`]} onDraft={value => keepDraft(entry, value)} onQuantity={amount => saveQuantity(entry, amount)} />)}</ul>
      </section>)}
      {Object.entries(drafts).filter(([key, draft]) => draft.date !== day.date || !day.entries.some(entry => key === `${day.date}:${entry.id}`)).map(([key, draft]) => <div key={key} className="grid min-w-0 gap-2 rounded-xl border border-outline p-4">
        <Label htmlFor={`recovery-${key}`}>Несохранённый ввод · {draft.date} · {draft.name} · {draft.unit}</Label><Input id={`recovery-${key}`} className="min-h-12" value={draft.value} readOnly /><p className="text-sm text-muted-foreground">Можно скопировать. В новый план автоматически не переносится.</p>
        <Button variant="outline" className="min-h-12 justify-self-start" onClick={() => setDrafts(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => id !== key)))}>Убрать черновик</Button>
      </div>)}
    </CardContent>
  </Card>
}
