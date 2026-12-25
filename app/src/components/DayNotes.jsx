import { useState } from 'react'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Label } from './ui/label'
import { dayState } from '../lib/day.js'

// Автоматически сохраняет заметки и оставляет доступ к черновикам исходных дат.
export default function DayNotes({ state, date, onSave, disabled, expanded, onExpand }) {
  const [drafts, setDrafts] = useState({})
  const [message, setMessage] = useState('')
  const pendingDrafts = Object.entries(drafts).filter(([key, text]) => text !== dayState(state, key).notes)

  // Записывает текст только за указанную дату, включая очистку и повтор после ошибки.
  function save(dateKey, text) {
    setDrafts(previous => ({ ...previous, [dateKey]: text }))
    const result = onSave(dateKey, text)
    if (result.ok) {
      setDrafts(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== dateKey)))
      setMessage('Заметка сохранена.')
    } else { setMessage(result.error); onExpand(true) }
  }

  return <Card id="notes" className="min-w-0 rounded-2xl md:col-span-2">
    <CardHeader><CardTitle className="text-xl">Заметки дня</CardTitle></CardHeader>
    <CardContent className="grid min-w-0 gap-4">
      <Button className="min-h-12 justify-self-start" variant="outline" aria-expanded={expanded} aria-controls="day-notes-content" onClick={() => onExpand(!expanded)}>{expanded ? 'Свернуть заметки' : 'Открыть заметки'}</Button>
      {(expanded || pendingDrafts.length > 0) && <div id="day-notes-content" className="grid min-w-0 gap-4">
        <Label htmlFor="day-notes">Заметка · {date}</Label>
        <textarea id="day-notes" className="min-h-32 w-full min-w-0 rounded-lg border border-outline bg-card p-4 text-base focus-visible:outline-2 focus-visible:outline-ring" value={drafts[date] ?? dayState(state, date).notes} readOnly={disabled} onChange={event => save(date, event.target.value)} />
        <p role="status" className="text-sm text-muted-foreground">{pendingDrafts.length === 0 && Object.keys(drafts).length > 0 ? 'Заметка сохранена.' : message || 'Сохраняется автоматически, включая очистку.'}</p>
        {pendingDrafts.map(([key, text]) => <div key={key} className="grid min-w-0 gap-2 rounded-xl border border-outline p-4">
          <Label htmlFor={`note-draft-${key}`}>Несохранённая заметка · {key}</Label>
          <textarea id={`note-draft-${key}`} className="min-h-24 w-full min-w-0 rounded-lg border border-outline bg-card p-4 text-base" value={text} readOnly />
          <Button className="min-h-12 justify-self-start" variant="outline" disabled={disabled} onClick={() => save(key, text)}>Повторить сохранение за {key}</Button>
        </div>)}
      </div>}
    </CardContent>
  </Card>
}
